import { beforeEach, describe, expect, it } from "vitest";
import { funnelFrom, getAgentActivity, parseRange, TIMELINE_LIMIT } from "@/core/agent-activity";
import { seedMerchant, seedProduct, setup } from "@/test/core-fixtures";

let t: ReturnType<typeof setup>;
let merchantId: string;
let productId: string;
const DAY = 24 * 60 * 60 * 1000;

function event(type: string, agentName: string, ageMs = 0, extra: Record<string, unknown> = {}) {
  return t.db.insert("agentEvent", {
    merchantId,
    type,
    agentName,
    createdAt: new Date(t.clock.now().getTime() - ageMs),
    ...extra,
  });
}

beforeEach(() => {
  t = setup();
  merchantId = seedMerchant(t.db).id;
  productId = seedProduct(t.db, merchantId, { name: "ShareThings Lifetime" }).id;
});

describe("getAgentActivity", () => {
  it("returns null for an unknown merchant", async () => {
    expect(await getAgentActivity(t.deps, "nope")).toBeNull();
  });

  it("counts the funnel and each agent within the range, ignoring older events and other merchants", async () => {
    for (let i = 0; i < 4; i++) event("search", "claude-code", 1000);
    event("search", "cursor", 2000);
    event("quote", "claude-code", 500, { productId });
    event("quote", "cursor", 600, { productId });
    event("checkout", "claude-code", 400, { productId, orderId: "ord_1" });
    event("paid", "claude-code", 300, { productId, orderId: "ord_1" });
    event("search", "claude-code", 8 * DAY); // outside 7 days
    const other = seedMerchant(t.db, { slug: "other", email: "o@x.test" }).id;
    t.db.insert("agentEvent", { merchantId: other, type: "search", agentName: "claude-code" });

    const a = (await getAgentActivity(t.deps, merchantId))!;
    expect(a.days).toBe(7);
    expect(a.funnel).toEqual([
      { type: "search", count: 5, percentOfPrevious: null },
      { type: "quote", count: 2, percentOfPrevious: 40 },
      { type: "checkout", count: 1, percentOfPrevious: 50 },
      { type: "paid", count: 1, percentOfPrevious: 100 },
      { type: "fulfilled", count: 0, percentOfPrevious: 0 },
    ]);
    expect(a.agents.map((x) => [x.name, x.total])).toEqual([
      ["claude-code", 7],
      ["cursor", 2],
    ]);
    expect(a.agents[0]!.counts).toEqual({ search: 4, quote: 1, checkout: 1, paid: 1, fulfilled: 0 });
    expect(a.agents[0]!.lastSeenAt).toEqual(new Date(t.clock.now().getTime() - 300));

    const month = (await getAgentActivity(t.deps, merchantId, { days: 30 }))!;
    expect(month.funnel[0]!.count).toBe(6);
  });

  it("lists the latest events first with product names, capped, and marks removed products", async () => {
    event("quote", "claude-code", 5000, { productId });
    event("paid", "cursor", 1000, { productId: "gone", orderId: "ord_9" });
    const a = (await getAgentActivity(t.deps, merchantId))!;
    expect(a.timeline.map((e) => [e.type, e.agentName, e.productName, e.orderId])).toEqual([
      ["paid", "cursor", null, "ord_9"],
      ["quote", "claude-code", "ShareThings Lifetime", null],
    ]);

    for (let i = 0; i < TIMELINE_LIMIT + 5; i++) event("search", "x", i);
    expect((await getAgentActivity(t.deps, merchantId))!.timeline).toHaveLength(TIMELINE_LIMIT);
  });

  it("never names another merchant's product", async () => {
    const other = seedMerchant(t.db, { slug: "other", email: "o@x.test" }).id;
    const foreign = seedProduct(t.db, other, { name: "Not yours" }).id;
    event("quote", "x", 0, { productId: foreign });
    expect((await getAgentActivity(t.deps, merchantId))!.timeline[0]!.productName).toBeNull();
  });

  it("is empty but complete for a merchant with no activity", async () => {
    const a = (await getAgentActivity(t.deps, merchantId))!;
    expect(a.funnel.every((s) => s.count === 0 && (s.percentOfPrevious === null))).toBe(true);
    expect(a.agents).toEqual([]);
    expect(a.timeline).toEqual([]);
  });
});

describe("parseRange and funnelFrom", () => {
  it("accept only the offered ranges", () => {
    expect(parseRange("30")).toBe(30);
    expect(parseRange(["7", "30"])).toBe(7);
    expect(parseRange("365")).toBe(7);
    expect(parseRange(undefined)).toBe(7);
  });

  it("leave the rate empty after an empty step", () => {
    expect(funnelFrom({ search: 0, quote: 3, checkout: 0, paid: 0, fulfilled: 0 }).map((s) => s.percentOfPrevious)).toEqual([
      null,
      null,
      0,
      null,
      null,
    ]);
  });
});
