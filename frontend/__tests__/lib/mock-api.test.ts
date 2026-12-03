import { beforeEach, describe, expect, it, vi } from "vitest";

const SPEEDY_ORDER_ID = "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d";
const ECONT_ORDER_ID = "b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e";

describe("mock-api cart additions", () => {
  beforeEach(() => vi.resetModules());

  it("reports the backend quantity-limit contract and preserves the accepted cart", async () => {
    const { addToCart, getCart } = await import("@/lib/mock-api");
    await addToCart("lavender-dreams-300ml", 10);

    await expect(addToCart("lavender-dreams-300ml", 1)).rejects.toMatchObject({
      code: "QUANTITY_LIMIT_EXCEEDED",
      details: { max_quantity: 10 },
    });
    expect((await getCart()).items).toEqual([
      expect.objectContaining({ product_id: "lavender-dreams-300ml", quantity: 10 }),
    ]);
  });
});

describe("mock-api order shipping", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it("auto-creates Speedy tracking when shipping a Speedy order", async () => {
    const { updateOrderStatus } = await import("@/lib/mock-api");

    await updateOrderStatus(SPEEDY_ORDER_ID, "confirmed");
    const shipped = await updateOrderStatus(SPEEDY_ORDER_ID, "shipped");

    expect(shipped.status).toBe("shipped");
    expect(shipped.tracking_number).toBe("63689182611");
    expect(shipped.tracking_carrier).toBe("speedy");
    expect(shipped.tracking_url).toBe(
      "https://www.speedy.bg/en/track-shipment?shipmentNumber=63689182611",
    );
  });

  it("still requires manual tracking when shipping a non-Speedy order", async () => {
    const { updateOrderStatus } = await import("@/lib/mock-api");

    await expect(updateOrderStatus(ECONT_ORDER_ID, "shipped")).rejects.toMatchObject({
      code: "TRACKING_REQUIRED",
    });
  });
});

describe("mock-api delivery place search", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it("matches door-delivery places by postcode", async () => {
    const { getDeliveryPlaces } = await import("@/lib/mock-api");

    const places = await getDeliveryPlaces("econt", "5972");

    expect(places).toEqual([{ name: "Искър", region: "Плевен", postal_code: "5972" }]);
  });

  it("does not collapse same-name and same-region places with different postcodes", async () => {
    const { getDeliveryPlaces } = await import("@/lib/mock-api");

    const places = await getDeliveryPlaces("speedy", "Искър");

    expect(places).toEqual([
      { name: "Искър", region: "Плевен", postal_code: "5868" },
      { name: "Искър", region: "Плевен", postal_code: "5972" },
    ]);
  });

  it("matches a settlement by the second word in its name", async () => {
    const { getDeliveryPlaces } = await import("@/lib/mock-api");

    const places = await getDeliveryPlaces("econt", "Пазар");

    expect(places).toContainEqual({ name: "Нови Пазар", region: "Шумен", postal_code: "9900" });
  });

  it("requires every token in a combined region and postcode query", async () => {
    const { getDeliveryPlaces } = await import("@/lib/mock-api");

    const places = await getDeliveryPlaces("econt", "Плевен 5972");

    expect(places).toEqual([{ name: "Искър", region: "Плевен", postal_code: "5972" }]);
  });

  it("includes manually supplemented door-delivery villages for both couriers", async () => {
    const { getDeliveryPlaces } = await import("@/lib/mock-api");

    const expected = { name: "Згориград", region: "Враца", postal_code: "3042" };

    expect(await getDeliveryPlaces("econt", "Згор")).toEqual([expected]);
    expect(await getDeliveryPlaces("speedy", "Згор")).toEqual([expected]);
  });

  it("includes Roman for Speedy from the served-place supplement", async () => {
    const { getDeliveryPlaces } = await import("@/lib/mock-api");

    expect(await getDeliveryPlaces("speedy", "Роман")).toEqual([
      { name: "Роман", region: "Враца", postal_code: "3130" },
    ]);
  });

  it("can expose Speedy office-city backfills without a known postcode", async () => {
    const { getDeliveryPlaces } = await import("@/lib/mock-api");

    expect(await getDeliveryPlaces("speedy", "Батак")).toEqual([
      { name: "Батак", region: null, postal_code: null },
    ]);
  });

  it("keeps the exact city ahead of broader region matches", async () => {
    const { getDeliveryPlaces } = await import("@/lib/mock-api");

    const places = await getDeliveryPlaces("econt", "Пловдив");

    expect(places[0]).toEqual({ name: "Пловдив", region: "Пловдив", postal_code: "4000" });
    expect(places).toContainEqual({ name: "Садово", region: "Пловдив", postal_code: "4122" });
  });
});


describe("mock fixed delivery pricing", () => {
  beforeEach(() => vi.resetModules());

  it.each([["София", 400], ["Пловдив", 600]] as const)("enforces the fee for %s despite a forged amount", async (city, expected) => {
    const api = await import("@/lib/mock-api");
    await api.addToCart("lavender-dreams-300ml", 1);
    const order = await api.createOrder({
      customer_email: "test@example.com", customer_name: "Test Buyer", payment_method: "card",
      delivery: { method: "door", door: { courier: "econt", city, postal_code: "1000", street: "Street 1", phone: "+359888123456" } },
      shipping_cents: 0, shipping_price_source: "flat", shipping_is_fallback: true,
    });
    expect(order.shipping_cents).toBe(expected);
    expect(order.shipping_price_source).toBe("fixed");
    expect(order.shipping_is_fallback).toBe(false);
    expect(order.total_cents).toBe(order.items_total_cents + expected);
    const persisted = await api.getOrder(order.id);
    expect(persisted.shipping_cents).toBe(expected);
  });

  it("uses the office catalogue city in previews and orders", async () => {
    const api = await import("@/lib/mock-api");
    const offices = await api.getDeliveryOffices("econt", "Пловдив");
    const office = offices[0]!;
    expect(office).toBeDefined();
    const quote = await api.calculateShipping({ method: "office", city: "Sofia", office_id: office.id, couriers: ["econt"], items_total_cents: 2000 });
    expect(quote.quotes[0]).toMatchObject({ cents: 600, price_source: "fixed", is_fallback: false, quoted_at: null });
    await api.addToCart("lavender-dreams-300ml", 1);
    const order = await api.createOrder({
      customer_email: "test@example.com", customer_name: "Test Buyer", payment_method: "card",
      delivery: { method: "office", office: { courier: "econt", office_id: office.id, office_name: office.name, office_type: office.type, city: "Sofia", phone: "+359888123456" } },
      shipping_cents: 0,
    });
    expect(order.shipping_cents).toBe(600);
    expect(order.delivery_details).toMatchObject({ city: "Пловдив" });
  });

  it("keeps free delivery for a qualifying cart", async () => {
    const api = await import("@/lib/mock-api");
    await api.addToCart("lavender-dreams-300ml", 3);
    const order = await api.createOrder({
      customer_email: "test@example.com", customer_name: "Test Buyer", payment_method: "card",
      delivery: { method: "door", door: { courier: "speedy", city: "София", postal_code: "1000", street: "Street 1", phone: "+359888123456" } },
      shipping_cents: 400,
    });
    expect(order.items_total_cents).toBeGreaterThanOrEqual(5000);
    expect(order.shipping_cents).toBe(0);
    expect(order.total_cents).toBe(order.items_total_cents);
  });
});
