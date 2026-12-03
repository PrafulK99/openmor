// A merchant's private agent activity page. Off unless MERCHANT_VIEW_TOKEN is set; opened with the
// merchant's own link (see `pnpm merchant:view-links`), which leaves an httpOnly cookie behind.
// Without a valid cookie every merchant id shows the same unlock form, so the page never tells
// whether a merchant exists.
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { ActivityView } from "@/app/_agents/activity-view";
import { UnlockForm } from "@/app/_agents/unlock-form";
import { getServerDeps } from "@/app/server-deps";
import { getAgentActivity, parseRange } from "@/core/agent-activity";
import { env } from "@/lib/env";
import { MERCHANT_VIEW_COOKIE, merchantViewPath, verifyMerchantViewToken } from "@/lib/merchant-view-token";

export const metadata: Metadata = {
  title: "Agent activity · OpenMoR",
  robots: { index: false, follow: false },
};

async function Activity({ params, searchParams }: PageProps<"/merchant/[merchantId]/agents">) {
  // Live data on every request: never prerendered or cached.
  await connection();
  const secret = env().MERCHANT_VIEW_TOKEN;
  if (!secret) notFound();

  const { merchantId } = await params;
  const path = merchantViewPath(merchantId);
  const token = (await cookies()).get(MERCHANT_VIEW_COOKIE)?.value;
  if (!verifyMerchantViewToken(secret, merchantId, token)) return <UnlockForm unlockUrl={`${path}/unlock`} />;

  const days = parseRange((await searchParams).days);
  const activity = await getAgentActivity(await getServerDeps(), merchantId, { days });
  if (!activity) notFound();
  return <ActivityView activity={activity} path={path} />;
}

export default function AgentsPage(props: PageProps<"/merchant/[merchantId]/agents">) {
  return (
    <Suspense fallback={<p style={{ padding: "2rem" }}>Loading agent activity…</p>}>
      <Activity {...props} />
    </Suspense>
  );
}
