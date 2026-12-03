# Merchant agent activity

Each merchant has a private page at `/merchant/{merchantId}/agents` showing what AI agents did with its products:

- **Funnel** for the last 7 or 30 days: search → quote → checkout → paid → delivered, with the conversion rate between steps.
- **Agents**: event counts per agent name.
- **Latest events**: the last 50, refreshed every 5 seconds while the tab is visible.

## What is logged (`AgentEvent`)

| Event | When | Where |
| --- | --- | --- |
| `search` | an MCP `search_products` call returned at least one of the merchant's products (one event per merchant per call) | `core/search.ts` |
| `quote` | `get_quote` stored a quote | `core/quotes.ts` |
| `checkout` | `checkout` created a new order (repeats of the same checkout are not counted) | `core/checkout.ts` |
| `paid` | the Dodo payment webhook moved the order to paid (once per order) | `core/orders.ts` |
| `fulfilled` | the first `get_order` that returned a delivery (an issued licence key, a subscription or credits), once per order. The order status is not changed. | `core/fulfillment.ts` |

- **Agent name.** This is the MCP session's client name: `clientInfo.name`, otherwise the User-Agent product token, otherwise the last name that session reported. If none of those exist, it is `unknown`. Agents report their own names and nothing verifies them.
- **Buyer data.** Events hold no emails, amounts or licence keys.
- **Failures.** Logging is best-effort. A failed write is logged by error class name only, and never changes a tool result, an order or a webhook response.
- **Scope.** Only the MCP tools pass an agent to core. Scripts and other callers log nothing.

## Access

The page is off until `MERCHANT_VIEW_TOKEN` (at least 32 characters) is set.

1. **Links.** Each merchant's token is `HMAC-SHA256(MERCHANT_VIEW_TOKEN, merchantId)`. Print the links with `pnpm merchant:view-links [slug]`.
2. **Opening a link.** The link carries the token in the URL `#fragment`, which browsers never send to servers. The page removes it from the address bar and posts it to `/merchant/{id}/agents/unlock`.
3. **The cookie.** That route checks the token in constant time and sets an `httpOnly`, `SameSite=Strict` cookie, limited to that merchant's page path, for 30 days.
4. **Refusals.** Without a valid cookie, every merchant id shows the same unlock form. A wrong token gets a bare 404.
5. **Revoking.** Changing `MERCHANT_VIEW_TOKEN` revokes every link.

The page is `noindex` and disallowed in `robots.txt`.
