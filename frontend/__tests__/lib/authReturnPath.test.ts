import { describe, expect, it } from "vitest";
import { callbackReturnPath, loginReturnPath, safeAuthReturnPath } from "@/lib/authReturnPath";

describe("auth return destinations", () => {
  it("retains the full shopping URL for ordinary sign-in", () => {
    expect(loginReturnPath({
      pathname: "/bg/products",
      search: "?category=candles&sort=price_asc",
      hash: "#collection",
    }, "/en/orders")).toBe("/bg/products?category=candles&sort=price_asc#collection");
  });

  it.each(["oauth_cancelled", "oauth_error", "internal_error"])("retains the original destination on %s retry", (error) => {
    expect(loginReturnPath({
      pathname: "/bg/auth/callback",
      search: "?error=" + error + "&redirect_to=%2Fen%2Forders",
      hash: "",
    }, "/bg/account#saved-products")).toBe("/bg/account#saved-products");
  });

  it("uses a valid callback query when stored retry destination is invalid", () => {
    expect(loginReturnPath({
      pathname: "/en/auth/callback",
      search: "?error=oauth_error&redirect_to=%2Fen%2Forders%3Fpage%3D2",
      hash: "",
    }, "/en/auth/callback?error=oauth_cancelled")).toBe("/en/orders?page=2");
  });

  it.each(["en", "bg"])("uses the %s account fallback for direct retry", (locale) => {
    expect(loginReturnPath({
      pathname: "/" + locale + "/auth/callback",
      search: "?error=oauth_cancelled",
      hash: "",
    }, null)).toBe("/" + locale + "/account");
  });

  it("prefers the validated callback result over storage after success", () => {
    expect(callbackReturnPath("/bg/products?category=candles&sort=price_asc#collection", "/en/orders", "bg"))
      .toBe("/bg/products?category=candles&sort=price_asc#collection");
  });

  it("uses valid storage when the callback result is unsafe", () => {
    expect(callbackReturnPath("//evil.example", "/bg/account#saved-products", "bg"))
      .toBe("/bg/account#saved-products");
  });

  it.each([
    null, "", "https://evil.example", "//evil.example", "/\\evil.example",
    "/en/auth/callback?error=oauth_cancelled", "/bg/auth/callback/", "/auth/callback",
    "/en/../auth/callback", "/en/%61uth/callback", "/en/products\n",
  ])("rejects unsafe or callback destination %s", (path) => {
    expect(safeAuthReturnPath(path)).toBeNull();
    expect(callbackReturnPath(path, null, "bg")).toBe("/bg/account");
  });
});
