import { describe, expect, it } from "vitest";
import { canRetryPayment, paymentOrderHref } from "@/lib/paymentRecovery";
import type { OrderResponse } from "@/lib/types";

const now = Date.parse("2026-12-03T12:00:00Z");
const order = { payment_method: "card", payment_status: "pending", status: "pending", reserved_until: "2026-12-03 12:15:00" } as OrderResponse;

describe("payment recovery links and eligibility", () => {
  it.each(["2026-12-03 12:15:00", "2026-12-03T12:15:00Z", "2026-12-03T14:15:00+02:00"])("treats backend timestamps as UTC (%s)", (reserved_until) => {
    expect(canRetryPayment({ ...order, reserved_until }, "token", now)).toBe(true);
  });
  it.each([null, "", "invalid", "2026-12-03 12:00:00"])("rejects a missing, invalid or expired reservation (%s)", (reserved_until) => {
    expect(canRetryPayment({ ...order, reserved_until }, "token", now)).toBe(false);
  });
  it.each([
    { payment_method: "cod" }, { payment_status: "paid" },
    { payment_status: "review_required" }, { status: "cancelled" },
  ] as Partial<OrderResponse>[])("rejects an ineligible order (%o)", (patch) => {
    expect(canRetryPayment({ ...order, ...patch }, "token", now)).toBe(false);
  });
  it("requires a token and accepts an eligible failed card order", () => {
    expect(canRetryPayment(order, null, now)).toBe(false);
    expect(canRetryPayment({ ...order, payment_status: "failed" }, "token", now)).toBe(true);
  });
  it("encodes the id and token without allowing additional query fields", () => {
    const token = "secret +&?/#=value";
    const href = paymentOrderHref("id/part", token, "/retry-payment");
    const url = new URL(href, "https://shop.example");
    expect(url.pathname).toBe("/orders/id%2Fpart/retry-payment");
    expect([...url.searchParams]).toEqual([["payment_return_token", token]]);
    expect(paymentOrderHref("id", null)).toBe("/orders/id");
  });
});
