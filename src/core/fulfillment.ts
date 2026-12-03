import { recordOrderEvent, type AgentRef } from "@/core/agent-events";
import type { CoreDeps } from "@/core/deps";
import { OpenMorError } from "@/core/errors";
import type { Fulfillment } from "@/core/types";

/** True when the buyer actually received something: an issued licence key, a subscription or credits. */
export function hasDelivery(f: Fulfillment): boolean {
  return f.licenseKeys.some((k) => k.key !== null) || f.subscription !== null || f.credits.length > 0;
}

/**
 * What a paid order delivered, read live from the provider every time. The result contains
 * secrets (licence keys, a customer portal link): hand it to the caller and never store or log
 * it. Order.fulfillment holds only the non-secret ids used to look it up.
 * Returns null when the order is not paid yet.
 *
 * With `agent`, the first read that returns a delivery is logged as the order's fulfilled event.
 * The order's status is left as it is.
 */
export async function getOrderFulfillment(deps: CoreDeps, orderId: string, agent?: AgentRef): Promise<Fulfillment | null> {
  const order = await deps.db.order.findUnique({ where: { id: orderId } });
  if (!order) throw new OpenMorError("ORDER_NOT_FOUND", `No order "${orderId}"`);
  if ((order.status !== "paid" && order.status !== "fulfilled") || !order.providerPaymentId) return null;

  const merchant = await deps.db.merchant.findUnique({ where: { id: order.merchantId } });
  if (!merchant) throw new OpenMorError("MERCHANT_NOT_FOUND", "Merchant of this order no longer exists");
  const fulfillment = await deps.adapterFor(merchant).getFulfillment(order.providerPaymentId);
  if (agent && hasDelivery(fulfillment)) await recordOrderEvent(deps, order.id, "fulfilled", agent.name ?? null);
  return fulfillment;
}
