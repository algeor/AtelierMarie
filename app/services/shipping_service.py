"""Fixed customer delivery fees, independent of courier pricing APIs."""

from app.constants import (
    FREE_SHIPPING_THRESHOLD_CENTS,
    SOFIA_SHIPPING_CENTS,
    STANDARD_SHIPPING_CENTS,
)
from app.models.delivery import Courier
from app.models.shipping import ShippingAddress, ShippingQuote
from app.services import delivery_service


def fixed_shipping_cents(city: str, items_total_cents: int) -> int:
    """Apply the fixed rate to the effective item subtotal (after discounts)."""
    if items_total_cents >= FREE_SHIPPING_THRESHOLD_CENTS:
        return 0
    if city.strip().casefold() in {"софия", "sofia"}:
        return SOFIA_SHIPPING_CENTS
    return STANDARD_SHIPPING_CENTS


async def calculate_quotes(
    *,
    couriers: list[Courier],
    method: str,
    city: str,
    office_id: str | None,
    address: ShippingAddress | None,
    items_total_cents: int,
) -> list[ShippingQuote]:
    """Compatibility preview endpoint; no courier calls or weight lookup.

    The preview subtotal is advisory. Order creation independently computes the
    effective cart subtotal and delivery fee before storing or charging it.
    """
    quotes = []
    for courier in couriers:
        destination_city = address.city if method == "door" and address else city
        if method == "office" and office_id:
            office = delivery_service.get_office(courier, office_id, locale="bg")
            if office is None:
                raise ValueError("Unknown delivery office")
            destination_city = office["city"]
        quotes.append(
            ShippingQuote(
                courier=courier,
                cents=fixed_shipping_cents(destination_city, items_total_cents),
                price_source="fixed",
                is_fallback=False,
                quoted_at=None,
            )
        )
    return quotes
