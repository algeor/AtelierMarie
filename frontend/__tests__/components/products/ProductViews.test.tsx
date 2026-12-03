import React from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ProductListingClient } from "@/components/products/ProductListingClient";
import { ProductCard } from "@/components/products/ProductCard";
import { PRODUCT_VIEW_STORAGE_KEY } from "@/components/products/productView";
import type { ProductResponse } from "@/lib/types";
import en from "@/messages/en.json";
import bg from "@/messages/bg.json";

const { replace, addToCart, toggleSaved, isSaved, trackAnalytics } = vi.hoisted(() => ({
  replace: vi.fn(), addToCart: vi.fn(), toggleSaved: vi.fn(), isSaved: vi.fn(), trackAnalytics: vi.fn(),
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/en/products", useRouter: () => ({ replace }) }));
vi.mock("@/i18n/navigation", () => ({
  Link: (props: React.AnchorHTMLAttributes<HTMLAnchorElement>) => <a {...props} />,
}));
vi.mock("@/contexts/CartContext", () => ({ useCart: () => ({ addToCart, openDrawer: vi.fn() }) }));
vi.mock("@/contexts/SavedProductsContext", () => ({
  useOptionalSavedProducts: () => ({
    isSaved, toggleSaved, isReady: true, pendingProductIds: new Set(),
    actionErrors: {}, retrySavedAction: vi.fn(),
  }),
}));
vi.mock("@/lib/analytics", () => ({ trackAnalytics }));

const product: ProductResponse = {
  id: "candle", name: "Handmade Candle", description: null,
  safety_warnings: null, care_instructions: null, materials: null, days_to_craft: null,
  price_cents: 2500, effective_price_cents: 2000, discount_percent: 20, discount_active: true,
  product_type: "candles", product_type_name: "Candles", category: null, category_name: null,
  labels: [], images: [], video: null, primary_image_url: null, primary_thumbnail_url: null,
  stock: 1, can_order: true, available_now: true, availability_status: "in_stock",
  ships_when_complete: true, is_active: true, is_featured: false,
  created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z",
};
const taxonomy = { product_types: [], categories: [], labels: [] };
function listing(locale: "en" | "bg" = "en", products = [product]) {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === "bg" ? bg : en}>
      <ProductListingClient products={products} taxonomy={taxonomy} total={products.length + 24}
        page={2} limit={24} filters={{ product_type: "candles", sort: "price_asc" }}
        returnTo="/products?type=candles&sort=price_asc&page=2" />
    </NextIntlClientProvider>,
  );
}

describe("product view selection", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.clearAllMocks();
    isSaved.mockReturnValue(false);
  });

  it("switches the existing cards without navigation, reset or repeated impressions", async () => {
    const user = userEvent.setup();
    const { container } = listing();
    const link = screen.getByRole("link", { name: /Handmade Candle/ });
    const impressions = () => trackAnalytics.mock.calls.filter(([name]) => name === "product_impression");
    expect(impressions()).toHaveLength(1);
    for (const name of ["Compact grid", "List", "Grid"]) {
      await user.click(screen.getByRole("button", { name }));
      expect(screen.getByRole("button", { name })).toHaveAttribute("aria-pressed", "true");
      expect(screen.getByRole("link", { name: /Handmade Candle/ })).toBe(link);
      expect(screen.getByText("€20.00")).toBeInTheDocument();
      expect(screen.getByText("€25.00")).toBeInTheDocument();
    }
    expect(container.querySelector("[data-product-view]")).toHaveAttribute("data-product-view", "grid");
    expect(replace).not.toHaveBeenCalled();
    expect(impressions()).toHaveLength(1);
  });

  it("restores the stored view without overwriting it and remembers it across locales", async () => {
    window.localStorage.setItem(PRODUCT_VIEW_STORAGE_KEY, "compact");
    vi.mocked(window.localStorage.setItem).mockClear();
    const first = listing();
    expect(screen.getByRole("button", { name: "Compact grid" })).toHaveAttribute("aria-pressed", "true");
    expect(window.localStorage.setItem).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "List" }));
    expect(window.localStorage.getItem(PRODUCT_VIEW_STORAGE_KEY)).toBe("list");
    first.unmount();
    listing("bg");
    expect(screen.getByRole("button", { name: "Списък" })).toHaveAttribute("aria-pressed", "true");
  });

  it("ignores invalid preferences and works when storage reads and writes fail", async () => {
    window.localStorage.setItem(PRODUCT_VIEW_STORAGE_KEY, "unknown");
    const first = listing();
    expect(screen.getByRole("button", { name: "Grid" })).toHaveAttribute("aria-pressed", "true");
    first.unmount();
    vi.mocked(window.localStorage.getItem).mockImplementationOnce(() => { throw new Error("blocked"); });
    vi.mocked(window.localStorage.setItem).mockImplementationOnce(() => { throw new Error("blocked"); });
    listing();
    await userEvent.click(screen.getByRole("button", { name: "List" }));
    expect(screen.getByRole("button", { name: "List" })).toHaveAttribute("aria-pressed", "true");
  });

  it("supports keyboard selection and empty results", async () => {
    listing("en", []);
    const group = screen.getByRole("group", { name: "Product view" });
    const compact = within(group).getByRole("button", { name: "Compact grid" });
    compact.focus();
    await userEvent.keyboard(" ");
    expect(compact).toHaveFocus();
    expect(compact).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("No products match your filters.")).toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
  });

  it.each(["grid", "compact", "list"] as const)("retains cart, save and orderability in %s", async (view) => {
    window.localStorage.setItem(PRODUCT_VIEW_STORAGE_KEY, view);
    listing("en", [product, { ...product, id: "unavailable", name: "Unavailable", can_order: false }]);
    const addButton = screen.getByRole("button", { name: "Add to Cart: Handmade Candle" });
    expect(screen.getByRole("button", { name: "Add to Cart: Unavailable" })).toBeDisabled();
    expect(addButton.closest("a")).toBeNull();
    await userEvent.click(addButton);
    expect(addToCart).toHaveBeenCalledWith("candle", 1);
    expect(addButton).toHaveAccessibleName("Added: Handmade Candle");
    await userEvent.click(screen.getByRole("button", { name: "Save product: Handmade Candle" }));
    expect(toggleSaved).toHaveBeenCalledWith("candle");
    expect(replace).not.toHaveBeenCalled();
  });

  it.each([
    ["en", en, "Save product: Handmade Candle", "Remove from saved products: Handmade Candle", "Add to Cart: Handmade Candle"],
    ["bg", bg, "Запази продукта: Handmade Candle", "Премахни от запазените продукти: Handmade Candle", "Добави в кошницата: Handmade Candle"],
  ] as const)("names card actions and saved state in %s", (locale, messages, saveName, removeName, addName) => {
    const card = <NextIntlClientProvider locale={locale} messages={messages}>
      <ProductCard product={product} />
    </NextIntlClientProvider>;
    const { rerender } = render(card);
    expect(screen.getByRole("button", { name: saveName })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: addName })).toBeEnabled();
    isSaved.mockReturnValue(true);
    rerender(<NextIntlClientProvider locale={locale} messages={messages}>
      <ProductCard product={product} />
    </NextIntlClientProvider>);
    expect(screen.getByRole("button", { name: removeName })).toHaveAttribute("aria-pressed", "true");
  });

  it("keeps the regular presentation for shared cards with no view prop", () => {
    const { container } = render(<NextIntlClientProvider locale="en" messages={en}>
      <ProductCard product={product} />
    </NextIntlClientProvider>);
    expect(container.querySelector('[class*="grid-cols-"]')).toBeNull();
    expect(screen.getByRole("link", { name: /Handmade Candle/ })).toHaveAttribute("href", "/products/candle");
  });
});
