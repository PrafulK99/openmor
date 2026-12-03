// Exchanges a merchant's view token for the page cookie. Logic and tests: src/app/_agents/unlock.ts.
import { handleUnlock } from "@/app/_agents/unlock";
import { env } from "@/lib/env";

export async function POST(req: Request, ctx: RouteContext<"/merchant/[merchantId]/agents/unlock">): Promise<Response> {
  const { merchantId } = await ctx.params;
  const { MERCHANT_VIEW_TOKEN, APP_URL } = env();
  return handleUnlock(req, merchantId, { secret: MERCHANT_VIEW_TOKEN, secure: APP_URL.startsWith("https://") });
}
