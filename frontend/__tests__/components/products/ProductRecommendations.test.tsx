import React from "react";
import { render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ProductRecommendations } from "@/components/products/ProductRecommendations";
import { getProductRecommendations } from "@/lib/api";
import type { ProductResponse } from "@/lib/types";
import en from "@/messages/en.json";
import bg from "@/messages/bg.json";

vi.mock("@/lib/api", () => ({ getProductRecommendations: vi.fn() }));
vi.mock("next-intl/server", () => ({
  getTranslations: async ({ locale }: { locale: "en" | "bg" }) =>
    (key: string) => (locale === "bg" ? bg : en).products[key as keyof typeof en.products],
}));
vi.mock("@/contexts/CartContext", () => ({
  useCart: () => ({ addToCart: vi.fn(), openDrawer: vi.fn() }),
}));
vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, href, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement>) =>
    <a href={href} {...props}>{children}</a>,
}));

const product: ProductResponse = {
  id: "suggested-candle", name: "Suggested Candle", description: null,
  safety_warnings: null, care_instructions: null, materials: null, days_to_craft: null,
  price_cents: 2500, effective_price_cents: 2500, discount_percent: null, discount_active: false,
  product_type: "candles", product_type_name: "Candles", category: null, category_name: null,
  labels: [], images: [], video: null, primary_image_url: null, primary_thumbnail_url: null,
  stock: 0, can_order: true, available_now: false, availability_status: "crafted_later",
  ships_when_complete: true, is_active: true, is_featured: false,
  created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z",
};

describe("ProductRecommendations", () => {
  beforeEach(() => vi.clearAllMocks());

  it.each(["en", "bg"] as const)("renders localized heading and existing cards in %s", async (locale) => {
    vi.mocked(getProductRecommendations).mockResolvedValue({ products: [product], total: 1, page: 1, limit: 4 });
    const section = await ProductRecommendations({ productId: "source", locale });
    render(<NextIntlClientProvider locale={locale} messages={locale === "bg" ? bg : en}>{section}</NextIntlClientProvider>);
    expect(screen.getByRole("heading", { name: locale === "bg" ? "Предложения за вас" : "Suggested for you" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Suggested Candle/ })).toHaveAttribute("href", "/products/suggested-candle");
    expect(getProductRecommendations).toHaveBeenCalledWith("source", locale, 4);
    expect(screen.getByRole("button")).toBeEnabled();
  });

  it("omits the complete section for empty results", async () => {
    vi.mocked(getProductRecommendations).mockResolvedValue({ products: [], total: 0, page: 1, limit: 4 });
    expect(await ProductRecommendations({ productId: "source", locale: "en" })).toBeNull();
  });

  it("omits the complete section when loading rejects", async () => {
    vi.mocked(getProductRecommendations).mockRejectedValue(new Error("unavailable"));
    expect(await ProductRecommendations({ productId: "source", locale: "en" })).toBeNull();
  });
});
