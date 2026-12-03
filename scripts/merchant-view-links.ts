// Print each merchant's private agent activity link. Needs MERCHANT_VIEW_TOKEN and APP_URL in .env.
// Usage: pnpm merchant:view-links [slug]
//
// The token sits in the #fragment, which browsers never send to the server; the page swaps it for
// an httpOnly cookie and removes it from the address bar. Anyone holding a link can open that
// merchant's page: send each link only to its merchant. Rotating MERCHANT_VIEW_TOKEN revokes all.
import { deps, printTable, run, usage } from "./_core";
import { merchantViewPath, merchantViewToken } from "../src/lib/merchant-view-token";

const args = process.argv.slice(2);
if (args.some((a) => a.startsWith("-"))) usage("pnpm merchant:view-links [slug]");
const slug = args[0]?.trim().toLowerCase();

void run(async () => {
  const secret = process.env.MERCHANT_VIEW_TOKEN?.trim();
  const appUrl = process.env.APP_URL?.trim().replace(/\/+$/, "");
  if (!secret || secret.length < 32) throw new Error("Set MERCHANT_VIEW_TOKEN (at least 32 characters) in .env first.");
  if (!appUrl) throw new Error("Set APP_URL in .env first.");

  const merchants = await deps.db.merchant.findMany({
    where: slug ? { slug } : {},
    select: { id: true, slug: true, name: true },
    orderBy: { slug: "asc" },
  });
  if (merchants.length === 0) throw new Error(slug ? `No merchant with slug "${slug}".` : "No merchants yet.");

  printTable(
    ["Merchant", "Slug", "Link"],
    merchants.map((m) => [m.name, m.slug, `${appUrl}${merchantViewPath(m.id)}#token=${merchantViewToken(secret, m.id)}`]),
  );
  console.log("\nEach link opens only its own merchant's page. Share it only with that merchant.");
});
