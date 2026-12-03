import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { agentNameOf, recordAgentEvents, recordOrderEvent, UNKNOWN_AGENT } from "@/core/agent-events";
import { createCheckout, type CheckoutDeps } from "@/core/checkout";
import { getOrderFulfillment, hasDelivery } from "@/core/fulfillment";
import { createQuote } from "@/core/quotes";
import { searchProducts } from "@/core/search";
import { handleWebhook } from "@/core/webhooks";
import { seedMerchant, seedProduct, setup } from "@/test/core-fixtures";
import { FAKE_LICENSE_KEY, payment, signedWebhook } from "@/test/fake-adapter";

let t: ReturnType<typeof setup>;
let deps: CheckoutDeps;
let merchantId: string;
let productId: string;
const agent = { name: "claude-code" };

const events = () => t.db.tables.agentEvent;
const ofType = (type: string) => events().filter((e) => e.type === type);

beforeEach(() => {
  t = setup();
  deps = { ...t.deps, appUrl: "http://localhost:3000" };
  merchantId = seedMerchant(t.db).id;
  productId = seedProduct(t.db, merchantId).id;
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => vi.restoreAllMocks());

async function quote(withAgent = true) {
  return createQuote(t.deps, { merchantId, productId, quantity: 1, buyer: { country: "DE" }, ...(withAgent ? { agent } : {}) });
}

function paidWebhook(orderId: string, id = "msg_1") {
  return handleWebhook(t.deps, {
    merchantId,
    ...signedWebhook({
      id,
      type: "payment.succeeded",
      occurredAt: "2026-10-21T12:05:00Z",
      payment: payment({ metadata: { openmor_order_id: orderId } }),
    }),
  });
}

describe("agentNameOf", () => {
  it("falls back to unknown and caps long self-reported names", () => {
    expect(agentNameOf(undefined)).toBe(UNKNOWN_AGENT);
    expect(agentNameOf("   ")).toBe(UNKNOWN_AGENT);
    expect(agentNameOf(" cursor ")).toBe("cursor");
    expect(Array.from(agentNameOf("n".repeat(500)))).toHaveLength(200);
  });
});

describe("recordAgentEvents", () => {
  it("never throws when the database fails, and logs only the error class name", async () => {
    vi.spyOn(t.db.agentEvent, "createMany").mockRejectedValueOnce(new Error("secret connection string"));
    await expect(recordAgentEvents(t.deps, [{ merchantId, type: "search" }])).resolves.toBeUndefined();
    expect(console.error).toHaveBeenCalledWith("agent event not recorded", { error: "Error" });
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("secret");
  });

  it("stores unknown when no agent name is given", async () => {
    await recordAgentEvents(t.deps, [{ merchantId, type: "search" }]);
    expect(events()[0]).toMatchObject({ merchantId, type: "search", agentName: "unknown", productId: null });
  });
});

describe("search logging", () => {
  it("logs one search event per merchant in the results, not per product", async () => {
    seedProduct(t.db, merchantId, { name: "ShareThings Pro" });
    const other = seedMerchant(t.db, { slug: "other", email: "o@x.test", name: "Other" }).id;
    seedProduct(t.db, other, { name: "Other Thing" });
    const results = await searchProducts(t.deps, { query: "", agent });
    expect(results).toHaveLength(3);
    expect(ofType("search").map((e) => e.merchantId).sort()).toEqual([merchantId, other].sort());
    expect(ofType("search").every((e) => e.agentName === "claude-code")).toBe(true);
  });

  it("logs nothing for an empty result or without an agent", async () => {
    await searchProducts(t.deps, { query: "no-such-thing", agent });
    await searchProducts(t.deps, { query: "" });
    expect(events()).toHaveLength(0);
  });

  it("still returns results when logging fails", async () => {
    vi.spyOn(t.db.agentEvent, "createMany").mockRejectedValueOnce(new Error("db down"));
    await expect(searchProducts(t.deps, { query: "", agent })).resolves.toHaveLength(1);
  });
});

describe("quote logging", () => {
  it("logs a quote event with product and quote ids", async () => {
    const q = await quote();
    expect(ofType("quote")).toEqual([
      expect.objectContaining({ merchantId, productId, quoteId: q.id, orderId: null, agentName: "claude-code" }),
    ]);
  });

  it("logs nothing without an agent (scripts)", async () => {
    await quote(false);
    expect(events()).toHaveLength(0);
  });

  it("still returns the quote when logging fails", async () => {
    vi.spyOn(t.db.agentEvent, "createMany").mockRejectedValueOnce(new Error("db down"));
    await expect(quote()).resolves.toMatchObject({ merchantId, status: "open" });
    expect(t.db.tables.quote).toHaveLength(1);
  });
});

describe("checkout logging", () => {
  it("logs a checkout event once: a repeat of the same checkout is not counted again", async () => {
    const q = await quote(false);
    const first = await createCheckout(deps, { quoteId: q.id, buyerEmail: "b@x.test", agent });
    await createCheckout(deps, { quoteId: q.id, buyerEmail: "b@x.test", agent });
    expect(ofType("checkout")).toEqual([
      expect.objectContaining({ merchantId, productId, quoteId: q.id, orderId: first.order.id, agentName: "claude-code" }),
    ]);
  });

  it("never stores the buyer email in an event", async () => {
    const q = await quote();
    await createCheckout(deps, { quoteId: q.id, buyerEmail: "secret-buyer@x.test", agent });
    expect(JSON.stringify(events())).not.toContain("secret-buyer");
  });

  it("keeps the order when logging fails", async () => {
    const q = await quote(false);
    vi.spyOn(t.db.agentEvent, "createMany").mockRejectedValueOnce(new Error("db down"));
    const { created } = await createCheckout(deps, { quoteId: q.id, buyerEmail: "b@x.test", agent });
    expect(created).toBe(true);
    expect(t.db.tables.order).toHaveLength(1);
    expect(t.db.tables.quote[0]!.status).toBe("used");
  });
});

describe("paid logging (webhook)", () => {
  async function orderBy(clientName: string | null) {
    const session = t.db.insert("agentSession", { tokenHash: "h".repeat(64), clientName, lastSeenAt: new Date() });
    const q = await quote(false);
    return (await createCheckout(deps, { quoteId: q.id, buyerEmail: "b@x.test", agentSessionId: session.id as string })).order.id;
  }

  it("logs paid once, attributed to the agent that checked the order out", async () => {
    const orderId = await orderBy("cursor");
    await paidWebhook(orderId, "msg_1");
    await paidWebhook(orderId, "msg_1"); // retry of the same delivery
    await paidWebhook(orderId, "msg_2"); // a second delivery for the same payment
    expect(ofType("paid")).toEqual([expect.objectContaining({ merchantId, productId, orderId, agentName: "cursor" })]);
  });

  it("uses unknown when the order has no agent session", async () => {
    const q = await quote(false);
    const orderId = (await createCheckout(deps, { quoteId: q.id, buyerEmail: "b@x.test" })).order.id;
    await paidWebhook(orderId);
    expect(ofType("paid")[0]).toMatchObject({ orderId, agentName: "unknown" });
  });

  it("logs nothing for a failed payment", async () => {
    const orderId = await orderBy("cursor");
    await handleWebhook(t.deps, {
      merchantId,
      ...signedWebhook({
        id: "msg_f",
        type: "payment.failed",
        occurredAt: "2026-10-21T12:05:00Z",
        payment: payment({ status: "failed", metadata: { openmor_order_id: orderId } }),
      }),
    });
    expect(events()).toHaveLength(0);
  });

  it("still marks the order paid when logging fails", async () => {
    const orderId = await orderBy("cursor");
    vi.spyOn(t.db.agentEvent, "createMany").mockRejectedValueOnce(new Error("db down"));
    const r = await paidWebhook(orderId);
    expect(r).toMatchObject({ outcome: "processed", changed: true });
    expect(t.db.tables.order[0]!.status).toBe("paid");
  });
});

describe("fulfilled logging", () => {
  let orderId: string;
  beforeEach(async () => {
    const q = await quote(false);
    orderId = (await createCheckout(deps, { quoteId: q.id, buyerEmail: "b@x.test" })).order.id;
  });

  it("logs fulfilled once, on the first read that returns a delivery, and leaves the status alone", async () => {
    await paidWebhook(orderId);
    await getOrderFulfillment(t.deps, orderId, agent);
    await getOrderFulfillment(t.deps, orderId, { name: "other" });
    expect(ofType("fulfilled")).toEqual([expect.objectContaining({ orderId, productId, agentName: "claude-code" })]);
    expect(t.db.tables.order[0]!.status).toBe("paid");
    expect(JSON.stringify(events())).not.toContain(FAKE_LICENSE_KEY);
  });

  it("logs nothing before payment, without an agent, or while nothing is delivered yet", async () => {
    await getOrderFulfillment(t.deps, orderId, agent);
    await paidWebhook(orderId);
    await getOrderFulfillment(t.deps, orderId);
    t.adapter.getFulfillment.mockResolvedValueOnce({
      paymentId: "pay_1",
      licenseKeys: [{ id: "lic_1", key: null, status: "pending", activationsLimit: null, expiresAt: null }],
      subscription: null,
      credits: [],
      portalUrl: null,
    });
    await getOrderFulfillment(t.deps, orderId, agent);
    expect(ofType("fulfilled")).toHaveLength(0);
  });

  it("recordOrderEvent ignores an unknown order", async () => {
    await recordOrderEvent(t.deps, "nope", "fulfilled", "x");
    expect(events()).toHaveLength(0);
  });
});

describe("hasDelivery", () => {
  const base = { paymentId: "p", licenseKeys: [], subscription: null, credits: [], portalUrl: "https://x" };
  it("needs an issued key, a subscription or credits; a portal link alone is not a delivery", () => {
    expect(hasDelivery(base)).toBe(false);
    expect(hasDelivery({ ...base, subscription: { id: "s", status: "active", nextBillingDate: null } })).toBe(true);
    expect(hasDelivery({ ...base, credits: [{ name: "c", balance: "1", unit: "u" }] })).toBe(true);
  });
});
