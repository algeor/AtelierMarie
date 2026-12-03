import { beforeEach, describe, expect, it, vi } from "vitest";

describe("mock catalogue ordering", () => {
  beforeEach(() => vi.resetModules());

  it("uses current type priorities before pagination, with customer sorts taking precedence", async () => {
    const api = await import("@/lib/mock-api");
    await api.createProduct({ id: "souvenir", name_en: "A souvenir", name_bg: "Сувенир",
      product_type: "souvenirs", price_cents: 100, stock: 4 });
    const first = await api.getProducts(1, 1, "en");
    expect(first.products[0]!.product_type).toBe("candles");
    expect((await api.getProducts(1, 1, "en", { sort: "price_asc" })).products[0]!.id).toBe("souvenir");
    await api.updateTaxonomyTerm("product-types", "souvenirs", { sort_order: 0 });
    await api.updateTaxonomyTerm("product-types", "candles", { sort_order: 1 });
    const reordered = await api.getProducts(1, 1, "bg");
    expect(reordered.products[0]!.id).toBe("souvenir");
    expect(reordered.products[0]!.product_type_name).toBe("Сувенири");
    expect((await api.getProducts(2, 1, "en")).products[0]!.product_type).toBe("candles");
    expect(reordered.total).toBe(first.total);
  });

  it("keeps products of inactive types at the end", async () => {
    const api = await import("@/lib/mock-api");
    await api.createProduct({ id: "souvenir", name_en: "Souvenir", product_type: "souvenirs", price_cents: 100, stock: 4 });
    await api.updateTaxonomyTerm("product-types", "candles", { is_active: false });
    const result = await api.getProducts(1, 100, "en");
    expect(result.products[0]!.id).toBe("souvenir");
    expect(result.products.some((product) => product.product_type === "candles")).toBe(true);
  });
});
