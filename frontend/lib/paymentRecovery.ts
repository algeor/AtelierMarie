import type { OrderResponse } from "@/lib/types";

/** Backend reservation timestamps without an offset are UTC. */
export function canRetryPayment(
  order: OrderResponse,
  token?: string | null,
  now = Date.now(),
): boolean {
  const timestamp = order.reserved_until?.trim().replace(" ", "T");
  const expiresAt = timestamp
    ? Date.parse(/(?:Z|[+-]\d{2}:?\d{2})$/i.test(timestamp) ? timestamp : `${timestamp}Z`)
    : NaN;
  return Boolean(
    token && order.payment_method === "card" &&
    (order.payment_status === "pending" || order.payment_status === "failed") &&
    order.status !== "cancelled" && Number.isFinite(expiresAt) && expiresAt > now,
  );
}

export function paymentOrderHref(
  orderId: string,
  token?: string | null,
  suffix: "" | "/confirmation" | "/retry-payment" = "",
): string {
  const params = new URLSearchParams();
  if (token) params.set("payment_return_token", token);
  return `/orders/${encodeURIComponent(orderId)}${suffix}${params.size ? `?${params}` : ""}`;
}
