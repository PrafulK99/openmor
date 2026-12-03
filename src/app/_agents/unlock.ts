// POST /merchant/{id}/agents/unlock: trade a merchant's view token for an httpOnly cookie, so the
// token never sits in a URL (server logs, history, Referer). Kept apart from route.ts for tests.
import { readBodyBytes } from "@/lib/read-body";
import {
  isMerchantIdShape,
  MERCHANT_VIEW_COOKIE,
  merchantViewPath,
  verifyMerchantViewToken,
} from "@/lib/merchant-view-token";

const MAX_BODY_BYTES = 1024;
const COOKIE_MAX_AGE_S = 30 * 24 * 60 * 60;

// One answer for every refusal: feature off, unknown merchant, bad token, bad request.
const notFound = () =>
  new Response(JSON.stringify({ error: "not found" }), { status: 404, headers: { "content-type": "application/json" } });

export interface UnlockOptions {
  /** MERCHANT_VIEW_TOKEN. Unset means the feature is off. */
  secret: string | undefined;
  /** Set the Secure flag (https deployments). */
  secure: boolean;
}

/**
 * 204 + Set-Cookie for the right token, else the same bare 404. Requires a JSON body, which a
 * cross-site HTML form cannot send without a CORS preflight, so other sites cannot post here.
 */
export async function handleUnlock(req: Request, merchantId: string, opts: UnlockOptions): Promise<Response> {
  if (!opts.secret || !isMerchantIdShape(merchantId)) return notFound();
  if (!req.headers.get("content-type")?.toLowerCase().startsWith("application/json")) return notFound();

  const body = await readBodyBytes(req, MAX_BODY_BYTES);
  if (!body.ok) return notFound();
  let token: unknown;
  try {
    token = (JSON.parse(new TextDecoder().decode(body.bytes)) as { token?: unknown }).token;
  } catch {
    return notFound();
  }
  if (typeof token !== "string") return notFound();
  token = token.trim();
  if (!verifyMerchantViewToken(opts.secret, merchantId, token as string)) return notFound();

  const cookie = [
    `${MERCHANT_VIEW_COOKIE}=${token as string}`,
    `Path=${merchantViewPath(merchantId)}`,
    `Max-Age=${COOKIE_MAX_AGE_S}`,
    "HttpOnly",
    "SameSite=Strict",
    ...(opts.secure ? ["Secure"] : []),
  ].join("; ");
  return new Response(null, { status: 204, headers: { "set-cookie": cookie, "cache-control": "no-store" } });
}
