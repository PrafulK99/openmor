// Per-merchant access tokens for the merchant agent activity page. Each token is derived from
// the MERCHANT_VIEW_TOKEN secret and the merchant id, so a merchant's link opens only that
// merchant's page, and nothing needs storing. Rotating the secret revokes every link.
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

/** Cookie holding the token for one merchant's page (scoped to that page's path). */
export const MERCHANT_VIEW_COOKIE = "omr_view";

// Versioned so the derivation can change later without colliding with old tokens.
const CONTEXT = "openmor:merchant-view:v1:";

/** Merchant ids are cuids or UUIDs. Anything else never gets a token or a cookie path. */
export function isMerchantIdShape(id: string): boolean {
  return /^[A-Za-z0-9_-]{1,64}$/.test(id);
}

/** The merchant's view token: base64url(HMAC-SHA256(secret, context + merchantId)). */
export function merchantViewToken(secret: string, merchantId: string): string {
  return createHmac("sha256", secret).update(CONTEXT + merchantId).digest("base64url");
}

/** Constant-time check. False when the feature is off (no secret) or no token was given. */
export function verifyMerchantViewToken(
  secret: string | undefined,
  merchantId: string,
  token: string | undefined | null,
): boolean {
  if (!secret || !token || !isMerchantIdShape(merchantId)) return false;
  // Hash both sides so the comparison is constant-time and equal-length whatever the input.
  const a = createHash("sha256").update(merchantViewToken(secret, merchantId)).digest();
  const b = createHash("sha256").update(token).digest();
  return timingSafeEqual(a, b);
}

/** Path of a merchant's activity page. The token goes in the #fragment, which browsers never send to servers. */
export function merchantViewPath(merchantId: string): string {
  return `/merchant/${encodeURIComponent(merchantId)}/agents`;
}
