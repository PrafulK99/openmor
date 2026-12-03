import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { AgentActivity } from "@/core/agent-activity";
import { funnelFrom } from "@/core/agent-activity";
import { ActivityView } from "./activity-view";
import { formatUtc, funnelBars, shortId } from "./view";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const at = new Date("2026-12-03T12:05:09Z");

function activity(overrides: Partial<AgentActivity> = {}): AgentActivity {
  return {
    merchant: { id: "m1", name: "ShareThings", isTest: false },
    days: 7,
    since: new Date(at.getTime() - 7 * 86_400_000),
    generatedAt: at,
    funnel: funnelFrom({ search: 10, quote: 4, checkout: 2, paid: 1, fulfilled: 1 }),
    agents: [
      { name: "<script>alert(1)</script>", counts: { search: 10, quote: 4, checkout: 2, paid: 1, fulfilled: 1 }, total: 18, lastSeenAt: at },
    ],
    timeline: [
      { id: "e1", type: "paid", agentName: "claude-code", productId: "p1", productName: "ShareThings Lifetime", orderId: "0d3f9a2c-aaaa-bbbb", createdAt: at },
      { id: "e2", type: "quote", agentName: "cursor", productId: "p9", productName: null, orderId: null, createdAt: at },
    ],
    ...overrides,
  };
}

describe("view model", () => {
  it("sizes bars against the largest step and words the conversion", () => {
    const bars = funnelBars(activity());
    expect(bars.map((b) => [b.label, b.count, b.widthPercent, b.conversion])).toEqual([
      ["Searches", 10, 100, null],
      ["Quotes", 4, 40, "40% of searches"],
      ["Checkouts", 2, 20, "50% of quotes"],
      ["Paid", 1, 10, "50% of checkouts"],
      ["Delivered", 1, 10, "100% of paid"],
    ]);
    expect(bars[1]!.title).toBe("Quotes: 4 (40% of searches)");
  });

  it("handles an empty funnel", () => {
    const bars = funnelBars({ funnel: funnelFrom({ search: 0, quote: 0, checkout: 0, paid: 0, fulfilled: 0 }) });
    expect(bars.every((b) => b.widthPercent === 0 && b.conversion === null)).toBe(true);
  });

  it("formats times in UTC and shortens order ids", () => {
    expect(formatUtc(at)).toBe("2026-12-03 12:05 UTC");
    expect(shortId("0d3f9a2c-aaaa-bbbb")).toBe("0d3f9a2c");
    expect(shortId(null)).toBeNull();
  });
});

describe("ActivityView", () => {
  it("renders funnel, agents and timeline, escaping self-reported names", () => {
    const html = renderToStaticMarkup(<ActivityView activity={activity()} path="/merchant/m1/agents" />);
    expect(html).toContain("ShareThings");
    expect(html).toContain("40% of searches");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html).not.toContain("<script>alert(1)");
    expect(html).toContain("ShareThings Lifetime");
    expect(html).toContain("Removed product");
    expect(html).toContain("0d3f9a2c");
    expect(html).not.toContain("aaaa-bbbb");
    expect(html).toContain('href="/merchant/m1/agents?days=30"');
    expect(html).toContain("not verified");
    expect(html).not.toContain("Test mode");
  });

  it("flags a test-mode merchant and shows empty states", () => {
    const html = renderToStaticMarkup(
      <ActivityView activity={activity({ merchant: { id: "m1", name: "T", isTest: true }, agents: [], timeline: [] })} path="/p" />,
    );
    expect(html).toContain("Test mode");
    expect(html).toContain("No agent activity in this period.");
    expect(html).toContain("Nothing yet.");
  });
});
