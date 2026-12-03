"""Fixed shipping previews must never depend on courier pricing or weight."""

from unittest.mock import AsyncMock

import pytest

from app.models.shipping import ShippingAddress
from app.services import econt_client, shipping_service, speedy_client


@pytest.mark.parametrize(
    "city, expected",
    [
        ("София", 400),
        (" Sofia ", 400),
        ("СОФИЯ", 400),
        ("sOfIa", 400),
        ("Пловдив", 600),
        ("Burgas", 600),
        ("Sofia province", 600),
        ("Банкя", 600),
    ],
)
@pytest.mark.parametrize("subtotal", [1800, 4999, 5000, 5001])
def test_fixed_rates_and_threshold(city, expected, subtotal):
    assert shipping_service.fixed_shipping_cents(city, subtotal) == (
        0 if subtotal >= 5000 else expected
    )


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "city, subtotal, expected", [("София", 2000, 400), ("Plovdiv", 2000, 600), ("Sofia", 5000, 0)]
)
async def test_preview_never_calls_couriers(monkeypatch, city, subtotal, expected):
    speedy = AsyncMock(side_effect=AssertionError("Courier pricing must not be called"))
    econt = AsyncMock(side_effect=AssertionError("Courier pricing must not be called"))
    monkeypatch.setattr(speedy_client, "calculate", speedy)
    monkeypatch.setattr(econt_client, "calculate", econt)
    quotes = await shipping_service.calculate_quotes(
        couriers=["speedy", "econt"],
        method="office",
        city=city,
        office_id=None,
        address=None,
        items_total_cents=subtotal,
    )
    assert [q.courier for q in quotes] == ["speedy", "econt"]
    assert all(q.cents == expected and q.price_source == "fixed" for q in quotes)
    assert all(not q.is_fallback and q.quoted_at is None for q in quotes)
    speedy.assert_not_called()
    econt.assert_not_called()


@pytest.mark.asyncio
async def test_exact_office_uses_catalogue_city():
    quotes = await shipping_service.calculate_quotes(
        couriers=["econt"],
        method="office",
        city="Sofia",
        office_id="econt-34024",
        address=None,
        items_total_cents=2000,
    )
    assert quotes[0].cents == 600  # Burgas locker, despite the forged city.


@pytest.mark.asyncio
async def test_door_preview_uses_address_city():
    quotes = await shipping_service.calculate_quotes(
        couriers=["econt"],
        method="door",
        city="Sofia",
        office_id=None,
        address=ShippingAddress(courier="econt", city="Plovdiv"),
        items_total_cents=2000,
    )
    assert quotes[0].cents == 600
