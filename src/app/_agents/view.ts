// Pure view model for the merchant agent activity page, kept apart from JSX for tests.
import type { AgentActivity } from "@/core/agent-activity";
import type { AgentEventType } from "@/generated/prisma/client";

export const STEP_LABEL: Record<AgentEventType, string> = {
  search: "Searches",
  quote: "Quotes",
  checkout: "Checkouts",
  paid: "Paid",
  fulfilled: "Delivered",
};

export const EVENT_LABEL: Record<AgentEventType, string> = {
  search: "Found in search",
  quote: "Quoted",
  checkout: "Started checkout",
  paid: "Paid",
  fulfilled: "Delivered to agent",
};

/** "2026-12-03T12:05:09Z" -> "2026-12-03 12:05 UTC". UTC on the server, so no hydration mismatch. */
export function formatUtc(d: Date): string {
  return `${d.toISOString().slice(0, 16).replace("T", " ")} UTC`;
}

/** Short, non-secret handle for an order in the timeline: the first 8 characters. */
export function shortId(id: string | null): string | null {
  return id ? id.slice(0, 8) : null;
}

export interface FunnelBar {
  type: AgentEventType;
  label: string;
  count: number;
  /** Bar length as a percent of the largest step (0-100). */
  widthPercent: number;
  /** e.g. "40% of quotes", or null for the first step / an empty previous step. */
  conversion: string | null;
  /** Hover text that restates the bar in words. */
  title: string;
}

export function funnelBars(activity: Pick<AgentActivity, "funnel">): FunnelBar[] {
  const max = Math.max(0, ...activity.funnel.map((s) => s.count));
  return activity.funnel.map((step, i) => {
    const prev = i > 0 ? activity.funnel[i - 1]! : null;
    const conversion =
      prev && step.percentOfPrevious !== null ? `${step.percentOfPrevious}% of ${STEP_LABEL[prev.type].toLowerCase()}` : null;
    return {
      type: step.type,
      label: STEP_LABEL[step.type],
      count: step.count,
      widthPercent: max === 0 ? 0 : Math.round((step.count * 100) / max),
      conversion,
      title: `${STEP_LABEL[step.type]}: ${step.count}${conversion ? ` (${conversion})` : ""}`,
    };
  });
}
