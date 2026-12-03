import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CreateOrderRequest } from "@/lib/types";

const checkout: CreateOrderRequest = {
  customer_email: "buyer@example.com",
  customer_name: "Test Buyer",
  payment_method: "card",
  delivery: { method: "door", door: { courier: "econt", city: "София", postal_code: "1000", street: "Street 1", phone: "+359888123456" } },
};

describe("mock payment recovery and COD eligibility", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_USE_MOCK_API", "true");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("Unexpected network request")));
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    window.history.replaceState(null, "", "/");
  });

  async function cardOrder() {
    const api = await import("@/lib/api");
    await api.addToCart("lavender-dreams-300ml", 1);
    return { api, order: await api.createOrder(checkout) };
  }

  it.each(["en", "bg"])("keeps %s recovery local, token-preserving and pending", async (locale) => {
    window.history.replaceState(null, "", `/${locale}/checkout`);
    const { api, order } = await cardOrder();
    expect(Date.parse(order.reserved_until!)).toBeGreaterThan(Date.now());
    const first = await api.createStripeRetrySession(order.id, order.payment_return_token);
    const second = await api.createStripeRetrySession(order.id, order.payment_return_token);
    expect(first).toEqual(second);
    const target = new URL(first.stripe_checkout_url, window.location.origin);
    expect(target.origin).toBe(window.location.origin);
    expect(target.pathname).toBe(`/${locale}/orders/${order.id}/confirmation`);
    expect(target.searchParams.get("token")).toBe(order.payment_return_token);
    expect((await api.getOrder(order.id)).payment_status).toBe("pending");
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([null, "wrong-token"])("rejects missing or wrong return tokens (%s) without network traffic", async (token) => {
    const { api, order } = await cardOrder();
    await expect(api.createStripeRetrySession(order.id, token)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("returns a failed mock order to pending without claiming payment", async () => {
    const { api, order } = await cardOrder();
    order.payment_status = "failed";
    await api.createStripeRetrySession(order.id, order.payment_return_token);
    expect((await api.getOrder(order.id)).payment_status).toBe("pending");
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each(["paid", "cancelled", "expired", "non-card"])("rejects a %s order", async (state) => {
    const { api, order } = await cardOrder();
    if (state === "paid") order.payment_status = "paid";
    if (state === "cancelled") order.status = "cancelled";
    if (state === "expired") order.reserved_until = new Date(Date.now() - 1).toISOString();
    if (state === "non-card") order.payment_method = "cod";
    await expect(api.createStripeRetrySession(order.id, order.payment_return_token)).rejects.toMatchObject({
      code: state === "paid" ? "ALREADY_PAID" : "INVALID_PAYMENT_STATE",
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    [4599, true], [4600, true], [4601, false], [4999, false], [5000, true], [5001, false],
  ] as const)("enforces COD against the server-derived total for subtotal %i", async (price, eligible) => {
    const mock = await import("@/lib/mock-api");
    await mock.updateProduct("lavender-dreams-300ml", { price_cents: price, discount_percent: 0 });
    await mock.addToCart("lavender-dreams-300ml", 1);
    const create = mock.createOrder({ ...checkout, payment_method: "cod", shipping_cents: 0 });
    if (eligible) {
      await expect(create).resolves.toMatchObject({ total_cents: price >= 5000 ? price : price + 400 });
    } else {
      await expect(create).rejects.toMatchObject({ code: "PAY_ON_DELIVERY_LIMIT_EXCEEDED", details: { max_cents: 5000 } });
      expect((await mock.getCart()).items).toHaveLength(1);
    }
  });

  it("uses the configured COD cap", async () => {
    const mock = await import("@/lib/mock-api");
    await mock.updateAdminPaymentSettings({ card_payments_enabled: true, pay_on_delivery_enabled: true, pay_on_delivery_max_cents: 1000 });
    await mock.addToCart("lavender-dreams-300ml", 1);
    await expect(mock.createOrder({ ...checkout, payment_method: "cod" })).rejects.toMatchObject({
      code: "PAY_ON_DELIVERY_LIMIT_EXCEEDED", details: { max_cents: 1000 },
    });
  });
});

describe("real payment-retry API contract", () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
  it("encodes the order id and sends the return token through the existing POST", async () => {
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_USE_MOCK_API", "false");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(
      JSON.stringify({ stripe_checkout_url: "https://checkout.stripe.com/test" }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    )));
    const { createStripeRetrySession } = await import("@/lib/api");
    await createStripeRetrySession("order/id", "return-token");
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining("/v1/orders/order%2Fid/stripe-session"),
      expect.objectContaining({ method: "POST", body: JSON.stringify({ payment_return_token: "return-token" }) }),
    );
  });
});
