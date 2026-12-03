// Read side of the agent activity log, for one merchant's private activity page.
// Reads our own database only, never the provider.
import type { AgentEventType } from "@/generated/prisma/client";
import { AGENT_EVENT_TYPES } from "@/core/agent-events";
import { nowFrom, type CoreDeps } from "@/core/deps";
import { isTestMerchant, merchantModeSelect } from "@/core/visibility";

/** Day ranges the page offers. */
export const ACTIVITY_RANGES = [7, 30] as const;
export type ActivityRange = (typeof ACTIVITY_RANGES)[number];
export const DEFAULT_RANGE: ActivityRange = 7;
export const TIMELINE_LIMIT = 50;

export interface FunnelStep {
  type: AgentEventType;
  count: number;
  /** Whole percent of the previous step's count. Null for the first step or when the previous step is 0. */
  percentOfPrevious: number | null;
}

export interface AgentSummary {
  /** Self-reported: data, not trusted. */
  name: string;
  counts: Record<AgentEventType, number>;
  total: number;
  lastSeenAt: Date;
}

export interface TimelineEvent {
  id: string;
  type: AgentEventType;
  agentName: string;
  productId: string | null;
  /** Null when the product no longer exists. */
  productName: string | null;
  orderId: string | null;
  createdAt: Date;
}

export interface AgentActivity {
  merchant: { id: string; name: string; isTest: boolean };
  days: ActivityRange;
  since: Date;
  generatedAt: Date;
  funnel: FunnelStep[];
  agents: AgentSummary[];
  timeline: TimelineEvent[];
}

/** "30" -> 30; anything else -> the default range. */
export function parseRange(value: string | string[] | undefined): ActivityRange {
  const n = Number(Array.isArray(value) ? value[0] : value);
  return (ACTIVITY_RANGES as readonly number[]).includes(n) ? (n as ActivityRange) : DEFAULT_RANGE;
}

const zeroCounts = (): Record<AgentEventType, number> =>
  Object.fromEntries(AGENT_EVENT_TYPES.map((t) => [t, 0])) as Record<AgentEventType, number>;

export function funnelFrom(counts: Record<AgentEventType, number>): FunnelStep[] {
  return AGENT_EVENT_TYPES.map((type, i) => {
    const prev = i === 0 ? 0 : counts[AGENT_EVENT_TYPES[i - 1]!];
    return { type, count: counts[type], percentOfPrevious: i === 0 || prev === 0 ? null : Math.round((counts[type] * 100) / prev) };
  });
}

/**
 * Funnel counts, per-agent counts and the latest events for one merchant over the last `days`.
 * Null when the merchant does not exist.
 */
export async function getAgentActivity(
  deps: CoreDeps,
  merchantId: string,
  options: { days?: ActivityRange } = {},
): Promise<AgentActivity | null> {
  const merchant = await deps.db.merchant.findUnique({
    where: { id: merchantId },
    select: { id: true, name: true, ...merchantModeSelect },
  });
  if (!merchant) return null;

  const days = options.days ?? DEFAULT_RANGE;
  const generatedAt = nowFrom(deps);
  const since = new Date(generatedAt.getTime() - days * 24 * 60 * 60 * 1000);
  const where = { merchantId, createdAt: { gte: since } };

  const [groups, rows] = await Promise.all([
    deps.db.agentEvent.groupBy({
      by: ["agentName", "type"],
      where,
      _count: { _all: true },
      _max: { createdAt: true },
    }),
    deps.db.agentEvent.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: TIMELINE_LIMIT,
    }),
  ]);

  const totals = zeroCounts();
  const byAgent = new Map<string, AgentSummary>();
  for (const g of groups) {
    const n = g._count._all;
    totals[g.type] += n;
    const a = byAgent.get(g.agentName) ?? { name: g.agentName, counts: zeroCounts(), total: 0, lastSeenAt: new Date(0) };
    a.counts[g.type] += n;
    a.total += n;
    const last = g._max.createdAt;
    if (last && last > a.lastSeenAt) a.lastSeenAt = last;
    byAgent.set(g.agentName, a);
  }
  const agents = [...byAgent.values()].sort((x, y) => y.total - x.total || x.name.localeCompare(y.name));

  const productIds = [...new Set(rows.map((r) => r.productId).filter((id): id is string => id !== null))];
  const products = productIds.length
    ? await deps.db.product.findMany({ where: { id: { in: productIds }, merchantId }, select: { id: true, name: true } })
    : [];
  const names = new Map(products.map((p) => [p.id, p.name]));

  return {
    merchant: { id: merchant.id, name: merchant.name, isTest: isTestMerchant(merchant) },
    days,
    since,
    generatedAt,
    funnel: funnelFrom(totals),
    agents,
    timeline: rows.map((r) => ({
      id: r.id,
      type: r.type,
      agentName: r.agentName,
      productId: r.productId,
      productName: r.productId ? (names.get(r.productId) ?? null) : null,
      orderId: r.orderId,
      createdAt: r.createdAt,
    })),
  };
}
