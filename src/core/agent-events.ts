// The agent activity log: what AI agents did with each merchant's products. Feeds the
// merchant's /merchant/{id}/agents page. Recording is best-effort: it never throws, so a
// logging failure can never change a tool result, a checkout or a webhook response.
import type { AgentEventType } from "@/generated/prisma/client";
import type { CoreDeps } from "@/core/deps";
import { limitText, TEXT_LIMITS } from "@/core/text";

export const AGENT_EVENT_TYPES = ["search", "quote", "checkout", "paid", "fulfilled"] as const satisfies readonly AgentEventType[];

/** Stored when the agent reported no name. */
export const UNKNOWN_AGENT = "unknown";

/**
 * The agent behind a core call. Protocol layers pass it to have the call logged; callers that
 * leave it out (scripts, tests) log nothing.
 */
export interface AgentRef {
  /** Self-reported client name (AgentSession.clientName). Data, not trusted. */
  name?: string | null;
}

export interface AgentEventInput {
  merchantId: string;
  type: AgentEventType;
  productId?: string | null;
  quoteId?: string | null;
  orderId?: string | null;
  agentName?: string | null;
}

/** Trimmed and length-limited agent name, or "unknown". */
export function agentNameOf(name: string | null | undefined): string {
  return limitText(name, TEXT_LIMITS.name) ?? UNKNOWN_AGENT;
}

function logFailure(err: unknown): void {
  // eslint-disable-next-line no-console -- error class name only, never the event or the error message
  console.error("agent event not recorded", { error: err instanceof Error ? err.name : "unknown" });
}

/**
 * Append events. Never throws. A second paid or fulfilled event for the same order is
 * skipped by the (orderId, type) unique key, so webhook retries and repeat calls log once.
 */
export async function recordAgentEvents(deps: CoreDeps, events: AgentEventInput[]): Promise<void> {
  if (events.length === 0) return;
  try {
    await deps.db.agentEvent.createMany({
      data: events.map((e) => ({
        merchantId: e.merchantId,
        type: e.type,
        productId: e.productId ?? null,
        quoteId: e.quoteId ?? null,
        orderId: e.orderId ?? null,
        agentName: agentNameOf(e.agentName),
      })),
      skipDuplicates: true,
    });
  } catch (err) {
    logFailure(err);
  }
}

/**
 * Record an order milestone (paid, fulfilled). Product and quote come from the order. Without
 * an agent name, the name of the agent that checked the order out is used. Never throws.
 */
export async function recordOrderEvent(
  deps: CoreDeps,
  orderId: string,
  type: Extract<AgentEventType, "paid" | "fulfilled">,
  agentName?: string | null,
): Promise<void> {
  try {
    const order = await deps.db.order.findUnique({
      where: { id: orderId },
      select: {
        merchantId: true,
        quoteId: true,
        quote: { select: { productId: true } },
        agentSession: { select: { clientName: true } },
      },
    });
    if (!order) return;
    await recordAgentEvents(deps, [
      {
        merchantId: order.merchantId,
        type,
        productId: order.quote?.productId ?? null,
        quoteId: order.quoteId,
        orderId,
        agentName: limitText(agentName, TEXT_LIMITS.name) ?? order.agentSession?.clientName ?? null,
      },
    ]);
  } catch (err) {
    logFailure(err);
  }
}
