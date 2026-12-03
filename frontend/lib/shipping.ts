import {
  FREE_SHIPPING_THRESHOLD_CENTS,
  SOFIA_SHIPPING_CENTS,
  STANDARD_SHIPPING_CENTS,
} from "@/lib/constants";
import type { DeliveryInfo } from "@/lib/types";

/** Customer delivery fee. Kept in parity with shipping_service.fixed_shipping_cents. */
export function fixedShippingCents(
  city: string | null | undefined,
  itemsTotalCents: number,
): number | null {
  if (itemsTotalCents >= FREE_SHIPPING_THRESHOLD_CENTS) return 0;
  const normalized = city?.trim().toLowerCase();
  if (!normalized) return null;
  return normalized === "sofia" || normalized === "софия"
    ? SOFIA_SHIPPING_CENTS
    : STANDARD_SHIPPING_CENTS;
}

/** Read only the active destination; a cleared office must not retain its city. */
export function deliveryShippingCents(
  delivery: Partial<DeliveryInfo>,
  itemsTotalCents: number,
): number | null {
  const city = delivery.method === "office"
    ? (delivery.office?.office_id ? delivery.office.city : null)
    : delivery.method === "door"
      ? delivery.door?.city
      : delivery.method === "internal"
        ? delivery.internal?.city
        : null;
  return fixedShippingCents(city, itemsTotalCents);
}
