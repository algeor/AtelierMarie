import React from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { renderWithIntl } from "../../test-utils";
import { ProductListingClient } from "@/components/products/ProductListingClient";
import type { ProductListQuery, ProductResponse, TaxonomyResponse } from "@/lib/types";
import { NextIntlClientProvider } from "next-intl";
import bgMessages from "@/messages/bg.json";

const { mockReplace } = vi.hoisted(() => ({
  mockReplace: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/en/products",
  useRouter: () => ({ replace: mockReplace }),
}));

vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, href, className }: { children: React.ReactNode; href: string; className?: string }) => (
    <a href={href} className={className}>{children}</a>
  ),
}));

vi.mock("@/contexts/CartContext", () => ({
  useCart: () => ({
    addToCart: vi.fn(),
    openDrawer: vi.fn(),
  }),
}));

vi.mock("@/contexts/SavedProductsContext", () => ({
  useOptionalSavedProducts: () => ({
    isSaved: () => false,
    toggleSaved: vi.fn(),
  }),
  useSavedProducts: () => ({
    isSaved: () => false,
    toggleSaved: vi.fn(),
  }),
}));

const taxonomy: TaxonomyResponse = {
  product_types: [
    { slug: "candles", name: "Candles", sort_order: 0 },
    { slug: "boxes", name: "Boxes", sort_order: 1 },
  ],
  categories: [
    { slug: "small", name: "Small", sort_order: 0 },
    { slug: "medium", name: "Medium", sort_order: 1 },
    { slug: "premium", name: "Premium", sort_order: 2 },
  ],
  labels: [
    { slug: "floral", name: "Floral", sort_order: 0 },
    { slug: "sculptural", name: "Sculptural", sort_order: 1 },
  ],
};

function product(overrides: Partial<ProductResponse>): ProductResponse {
  return {
    id: "product-1",
    name: "Product",
    description: null,
    safety_warnings: null,
    care_instructions: null,
    materials: null,
    days_to_craft: null,
    price_cents: 1200,
    effective_price_cents: 1200,
    discount_percent: null,
    discount_active: false,
    category: "small",
    category_name: "Small",
    product_type: "candles",
    product_type_name: "Candles",
    labels: [],
    images: [],
    video: null,
    primary_image_url: null,
    primary_thumbnail_url: null,
    stock: 3,
    can_order: true,
    available_now: true,
    availability_status: "in_stock",
    ships_when_complete: true,
    is_active: true,
    is_featured: false,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

const products = [
  product({ id: "candle-small", name: "Small Candle", category: "small", category_name: "Small" }),
  product({ id: "candle-medium", name: "Medium Candle", category: "medium", category_name: "Medium" }),
  product({
    id: "box-premium",
    name: "Premium Gift Box",
    category: "premium",
    category_name: "Premium",
    product_type: "boxes",
    product_type_name: "Boxes",
  }),
];

function renderListing(options: {
  products?: ProductResponse[];
  listingTaxonomy?: TaxonomyResponse;
  total?: number;
  page?: number;
  limit?: number;
  filters?: ProductListQuery;
} = {}) {
  const listingProducts = options.products ?? products;
  return renderWithIntl(
    <ProductListingClient
      products={listingProducts}
      taxonomy={options.listingTaxonomy ?? taxonomy}
      total={options.total ?? listingProducts.length}
      page={options.page ?? 1}
      limit={options.limit ?? 24}
      filters={options.filters ?? {}}
    />,
  );
}

describe("ProductListingClient discovery controls", () => {
  beforeEach(() => {
    mockReplace.mockClear();
    window.history.replaceState(null, "", "/en/products");
  });

  it("opens named advanced filters with product types and nested categories", async () => {
    const user = userEvent.setup();
    renderListing();

    await user.click(screen.getByRole("button", { name: "Filters" }));

    const menu = screen.getByRole("dialog", { name: "Filters" });
    expect(within(menu).getByRole("button", { name: /Candles/ })).toBeInTheDocument();
    expect(within(menu).getByRole("button", { name: /Boxes/ })).toBeInTheDocument();
    expect(within(menu).getByRole("button", { name: "Small" })).toBeInTheDocument();
    expect(within(menu).getByRole("button", { name: "Medium" })).toBeInTheDocument();
    expect(within(menu).getByRole("button", { name: "Premium" })).toBeInTheDocument();

    await user.click(within(menu).getByRole("button", { name: /Boxes/ }));

    expect(within(menu).getByRole("button", { name: "Premium" })).toBeInTheDocument();
  });

  it("navigates when filtering by product type and category from the menu", async () => {
    const user = userEvent.setup();
    renderListing();

    await user.click(screen.getByRole("button", { name: "Filters" }));
    const menu = screen.getByRole("dialog", { name: "Filters" });
    await user.click(within(menu).getByRole("button", { name: /Boxes/ }));
    await user.click(within(menu).getByRole("button", { name: "Premium" }));

    expect(screen.queryByRole("dialog", { name: "Filters" })).not.toBeInTheDocument();
    expect(mockReplace).toHaveBeenLastCalledWith(
      "/en/products?type=boxes&category=premium",
      { scroll: false },
    );
    expect(screen.getByRole("button", { name: "Boxes" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Premium/ })).toBeInTheDocument();
  });

  it("renders the server-ordered products for the current sort", async () => {
    renderListing({
      products: [
        product({
          id: "plain-candle",
          name: "Plain Candle",
          price_cents: 2000,
          effective_price_cents: 2000,
        }),
        product({
          id: "sale-candle",
          name: "Sale Candle",
          price_cents: 5000,
          effective_price_cents: 1000,
          discount_percent: 80,
          discount_active: true,
        }),
      ],
      filters: { sort: "price_asc" },
    });

    await waitFor(() => {
      const names = screen.getAllByRole("heading", { level: 3 }).map((heading) => heading.textContent);
      expect(names).toEqual(["Plain Candle", "Sale Candle"]);
    });
  });

  it("hydrates supported product type and category filters from server props", async () => {
    renderListing({
      products: [products[2]!],
      filters: { product_type: "boxes", category: "premium" },
    });

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Premium Gift Box" })).toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: "Small Candle" })).not.toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: "Medium Candle" })).not.toBeInTheDocument();
    });

    expect(screen.getByRole("button", { name: "Boxes" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Premium/ })).toBeInTheDocument();
  });

  it("hydrates supported label filters from server props", async () => {
    renderListing({
      products: [
        product({
          id: "floral-candle",
          name: "Floral Candle",
          labels: [{ slug: "floral", name: "Floral" }],
        }),
      ],
      filters: { labels: ["floral"] },
    });

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Floral Candle" })).toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: "Plain Candle" })).not.toBeInTheDocument();
    });

    expect(screen.getByRole("button", { name: /Floral/ })).toBeInTheDocument();
  });

  it("navigates pagination through the URL", async () => {
    const user = userEvent.setup();
    renderListing({ total: 30, page: 1, limit: 24 });

    await user.click(screen.getByRole("button", { name: "Next" }));

    expect(mockReplace).toHaveBeenLastCalledWith("/en/products?page=2", {
      scroll: false,
    });
  });

  it("shows search, sorting and every returned type in admin order before opening filters", () => {
    renderListing({
      listingTaxonomy: {
        ...taxonomy,
        product_types: [
          { slug: "souvenirs", name: "Souvenirs", sort_order: 0 },
          { slug: "boxes", name: "Boxes", sort_order: 1 },
          { slug: "candles", name: "Candles", sort_order: 2 },
        ],
      },
    });

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("searchbox", { name: "Search products" })).toBeVisible();
    expect(screen.getByRole("combobox", { name: "Sort products" })).toBeVisible();
    const types = within(screen.getByRole("group", { name: "Product Type" }));
    expect(types.getAllByRole("button").map((button) => button.textContent)).toEqual([
      "All pieces", "Souvenirs", "Boxes", "Candles",
    ]);
    expect(types.getByRole("button", { name: "All pieces" })).toHaveAttribute("aria-pressed", "true");
  });

  it("switches visible types without losing search, labels, availability or sorting", async () => {
    const user = userEvent.setup();
    renderListing({
      page: 2,
      total: 40,
      filters: { product_type: "candles", category: "small", labels: ["floral"], in_stock: true, q: "gift", sort: "price_asc" },
    });
    const types = within(screen.getByRole("group", { name: "Product Type" }));
    await user.click(types.getByRole("button", { name: "Boxes" }));

    expect(mockReplace).toHaveBeenLastCalledWith(
      "/en/products?type=boxes&labels=floral&in_stock=1&q=gift&sort=price_asc",
      { scroll: false },
    );
    expect(types.getByRole("button", { name: "Boxes" })).toHaveAttribute("aria-pressed", "true");

    await user.click(types.getByRole("button", { name: "All pieces" }));
    expect(mockReplace).toHaveBeenLastCalledWith(
      "/en/products?labels=floral&in_stock=1&q=gift&sort=price_asc",
      { scroll: false },
    );
  });

  it("debounces visible search and resets pagination while retaining other filters", async () => {
    const user = userEvent.setup();
    renderListing({
      page: 2,
      total: 40,
      filters: { product_type: "boxes", labels: ["floral"], sort: "newest" },
    });
    await user.type(screen.getByRole("searchbox", { name: "Search products" }), "gift");
    expect(mockReplace).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(mockReplace).toHaveBeenLastCalledWith(
        "/en/products?type=boxes&labels=floral&q=gift&sort=newest",
        { scroll: false },
      );
    });
  });

  it("changes visible sorting without clearing combined discovery filters", async () => {
    const user = userEvent.setup();
    renderListing({
      page: 2,
      total: 40,
      filters: { product_type: "candles", category: "premium", labels: ["floral"], in_stock: true, q: "candle" },
    });
    await user.selectOptions(screen.getByRole("combobox", { name: "Sort products" }), "price_desc");
    expect(mockReplace).toHaveBeenLastCalledWith(
      "/en/products?type=candles&category=premium&labels=floral&in_stock=1&q=candle&sort=price_desc",
      { scroll: false },
    );
  });

  it("counts advanced filters and lets availability be removed directly", async () => {
    const user = userEvent.setup();
    renderListing({ filters: { product_type: "candles", category: "premium", labels: ["floral"], in_stock: true, q: "candle" } });
    expect(screen.getByRole("button", { name: "Filters (3)" })).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Remove filter: In stock only" }));
    expect(mockReplace).toHaveBeenLastCalledWith(
      "/en/products?type=candles&category=premium&labels=floral&q=candle",
      { scroll: false },
    );
    expect(screen.getByRole("button", { name: "Filters (2)" })).toBeVisible();
  });

  it("keeps keyboard focus in advanced filters and restores it on Escape", async () => {
    const user = userEvent.setup();
    renderListing();
    const trigger = screen.getByRole("button", { name: "Filters" });
    await user.click(trigger);
    const menu = screen.getByRole("dialog", { name: "Filters" });
    const close = within(menu).getByRole("button", { name: "Close filters" });
    await waitFor(() => expect(close).toHaveFocus());
    expect(document.body.style.overflow).toBe("hidden");
    expect(within(menu).queryByRole("searchbox")).not.toBeInTheDocument();
    expect(within(menu).queryByRole("combobox")).not.toBeInTheDocument();

    await user.tab({ shift: true });
    expect(within(menu).getByRole("checkbox", { name: "In stock only" })).toHaveFocus();
    await user.tab();
    expect(close).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
    expect(document.body.style.overflow).toBe("");
  });

  it("renders discovery labels and public type names in Bulgarian", async () => {
    const user = userEvent.setup();
    render(
      <NextIntlClientProvider locale="bg" messages={bgMessages}>
        <ProductListingClient
          products={[]}
          taxonomy={{ ...taxonomy, product_types: [{ slug: "candles", name: "Свещи", sort_order: 0 }] }}
          total={0}
          page={1}
          limit={24}
          filters={{}}
        />
      </NextIntlClientProvider>,
    );
    expect(screen.getByRole("button", { name: "Всички изделия" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Свещи" })).toBeVisible();
    expect(screen.getByRole("searchbox", { name: "Търсене на продукти" })).toHaveAttribute("placeholder", "Търсене в колекцията…");
    expect(screen.getByRole("combobox", { name: "Подреждане на продукти" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Филтри" }));
    expect(screen.getByRole("dialog", { name: "Филтри" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Затвори филтрите" })).toBeInTheDocument();
  });
});
