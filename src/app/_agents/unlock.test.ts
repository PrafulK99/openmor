import { describe, expect, it } from "vitest";
import { merchantViewToken } from "@/lib/merchant-view-token";
import { handleUnlock } from "./unlock";

const SECRET = "s".repeat(32);
const ID = "cm0merchant";

function post(body: unknown, contentType = "application/json") {
  return new Request(`http://localhost/merchant/${ID}/agents/unlock`, {
    method: "POST",
    headers: { "content-type": contentType },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

const opts = { secret: SECRET, secure: true };

describe("handleUnlock", () => {
  it("sets an httpOnly, strict, path-scoped cookie for the merchant's own token", async () => {
    const token = merchantViewToken(SECRET, ID);
    const res = await handleUnlock(post({ token: ` ${token} ` }), ID, opts);
    expect(res.status).toBe(204);
    const cookie = res.headers.get("set-cookie")!;
    expect(cookie).toContain(`omr_view=${token}`);
    expect(cookie).toContain(`Path=/merchant/${ID}/agents`);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Strict/);
    expect(cookie).toMatch(/Secure/);
  });

  it("omits Secure on plain-http development", async () => {
    const res = await handleUnlock(post({ token: merchantViewToken(SECRET, ID) }), ID, { secret: SECRET, secure: false });
    expect(res.headers.get("set-cookie")).not.toMatch(/Secure/);
  });

  it("answers every refusal with the same bare 404 and no cookie", async () => {
    const cases: [Request, string, typeof opts | { secret: undefined; secure: boolean }][] = [
      [post({ token: merchantViewToken(SECRET, ID) }), ID, { secret: undefined, secure: true }], // feature off
      [post({ token: merchantViewToken(SECRET, "other") }), ID, opts], // another merchant's token
      [post({ token: "nope" }), ID, opts],
      [post({ token: 42 }), ID, opts],
      [post("not json"), ID, opts],
      [post(`token=${merchantViewToken(SECRET, ID)}`, "application/x-www-form-urlencoded"), ID, opts], // cross-site form
      [post({ token: merchantViewToken(SECRET, "a;b") }), "a;b", opts], // id that could break the cookie
      [post({ token: "x".repeat(2000) }), ID, opts], // body too large
    ];
    for (const [req, id, o] of cases) {
      const res = await handleUnlock(req, id, o);
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual({ error: "not found" });
      expect(res.headers.get("set-cookie")).toBeNull();
    }
  });
});
