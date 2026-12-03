import { describe, expect, it } from "vitest";
import {
  isMerchantIdShape,
  merchantViewPath,
  merchantViewToken,
  verifyMerchantViewToken,
} from "@/lib/merchant-view-token";

const SECRET = "s".repeat(32);

describe("merchant view tokens", () => {
  it("are stable per merchant, differ between merchants and between secrets, and are URL-safe", () => {
    const a = merchantViewToken(SECRET, "m_a");
    expect(merchantViewToken(SECRET, "m_a")).toBe(a);
    expect(merchantViewToken(SECRET, "m_b")).not.toBe(a);
    expect(merchantViewToken("t".repeat(32), "m_a")).not.toBe(a);
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(a).not.toContain(SECRET);
  });

  it("verify only the right merchant's token", () => {
    const token = merchantViewToken(SECRET, "m_a");
    expect(verifyMerchantViewToken(SECRET, "m_a", token)).toBe(true);
    expect(verifyMerchantViewToken(SECRET, "m_b", token)).toBe(false);
    expect(verifyMerchantViewToken(SECRET, "m_a", token.slice(1))).toBe(false);
    expect(verifyMerchantViewToken(SECRET, "m_a", "")).toBe(false);
    expect(verifyMerchantViewToken(SECRET, "m_a", undefined)).toBe(false);
  });

  it("verify nothing when the feature is off", () => {
    expect(verifyMerchantViewToken(undefined, "m_a", merchantViewToken(SECRET, "m_a"))).toBe(false);
    expect(verifyMerchantViewToken("", "m_a", "x")).toBe(false);
  });

  it("refuse odd merchant ids that could break a cookie path", () => {
    expect(isMerchantIdShape("cm0abc_-123")).toBe(true);
    expect(isMerchantIdShape("a;b")).toBe(false);
    expect(isMerchantIdShape("../x")).toBe(false);
    expect(verifyMerchantViewToken(SECRET, "a;b", merchantViewToken(SECRET, "a;b"))).toBe(false);
    expect(merchantViewPath("m_a")).toBe("/merchant/m_a/agents");
  });
});
