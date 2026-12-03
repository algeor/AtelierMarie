import { describe, it, expect } from "vitest";
import { deliveryShippingCents, fixedShippingCents } from "@/lib/shipping";
import type { DeliveryInfo } from "@/lib/types";

describe("fixed delivery fees", () => {
  it.each([
    ["София", 400], [" Sofia ", 400], ["sOfIa", 400], ["СОФИЯ", 400],
    ["Plovdiv", 600], ["Банкя", 600], ["Sofia province", 600],
  ])("prices %s with the free-shipping boundary", (city, expected) => {
    expect(fixedShippingCents(city, 4999)).toBe(expected);
    expect(fixedShippingCents(city, 5000)).toBe(0);
    expect(fixedShippingCents(city, 5001)).toBe(0);
  });
  it("does not silently charge zero or six euros before a destination is known", () => {
    expect(fixedShippingCents(" ", 2000)).toBeNull();
    expect(deliveryShippingCents({}, 2000)).toBeNull();
    expect(deliveryShippingCents({}, 5000)).toBe(0);
    expect(deliveryShippingCents({ method: "office", office: { office_id: "", city: "Sofia" } } as DeliveryInfo, 2000)).toBeNull();
  });
  it.each(["office", "door", "internal"] as const)("uses the same city rate for %s", (method) => {
    for (const [city, expected] of [["Sofia", 400], ["Varna", 600]] as const) {
      const delivery = { method, [method]: { office_id: "selected", city } } as DeliveryInfo;
      expect(deliveryShippingCents(delivery, 2000)).toBe(expected);
    }
  });
});
