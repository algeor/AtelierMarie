import { beforeEach, describe, expect, it, vi } from "vitest";

describe("Recommendation API contract", () => {
  beforeEach(() => { vi.resetModules(); vi.stubEnv("NEXT_PUBLIC_USE_MOCK_API", "false"); });

  it("encodes product ID and forwards locale/limit through the existing HTTP wrapper", async () => {
    const result = { products: [], total: 0, page: 1, limit: 12 };
    global.fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify(result)));
    const { getProductRecommendations } = await import("@/lib/api");
    expect(await getProductRecommendations("a/b", "bg", 100)).toEqual(result);
    expect(global.fetch).toHaveBeenCalledWith(
      "http://localhost:8000/v1/products/a%2Fb/recommendations?limit=100&locale=bg",
      expect.objectContaining({ cache: "no-store" }),
    );
  });

  it("uses the four-product default and preserves API failures for section omission", async () => {
    global.fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: { code: "SERVICE_UNAVAILABLE", message: "Unavailable", details: null } }), { status: 503 }));
    const { getProductRecommendations } = await import("@/lib/api");
    await expect(getProductRecommendations("source")).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    expect(global.fetch).toHaveBeenCalledWith(expect.stringContaining("/source/recommendations?limit=4"), expect.any(Object));
  });

  it("mock facade excludes the source, clamps limits and returns stable public products", async () => {
    vi.stubEnv("NEXT_PUBLIC_USE_MOCK_API", "true");
    const api = await import("@/lib/api");
    const catalog = await api.getProducts(1, 100, "en");
    const source = catalog.products[0];
    if (!source) throw new Error("Mock catalog unexpectedly empty");
    const a = await api.getProductRecommendations(source.id, "en", 100);
    const b = await api.getProductRecommendations(source.id, "bg", 100);
    expect(a.limit).toBe(12);
    expect(a.total).toBe(catalog.total - 1);
    expect(a.products.length).toBeLessThanOrEqual(12);
    expect(a.products.every((p) => p.is_active && p.id !== source.id && p.can_order)).toBe(true);
    expect(a.products.map((p) => p.id)).toEqual(b.products.map((p) => p.id));
    await expect(api.getProductRecommendations("missing")).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(api.getProductRecommendations(source.id, "en", 0)).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
  });
});
