import React from "react";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextIntlClientProvider } from "next-intl";
import type { ProductResponse } from "@/lib/types";
import ProductDetailPage, { generateMetadata } from "@/app/[locale]/products/[id]/page";
import ProductsPage from "@/app/[locale]/products/page";
import { getProduct, getProducts } from "@/lib/api";
import enMessages from "@/messages/en.json";
import bgMessages from "@/messages/bg.json";

vi.mock("next/navigation", () => ({
  notFound: vi.fn(() => {
    throw new Error("not found");
  }),
  usePathname: () => "/en/products",
  useRouter: () => ({ replace: vi.fn() }),
}));

vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
}));

vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, href, className, locale }: { children: React.ReactNode; href: string; className?: string; locale?: string }) => (
    <a href={locale ? `/${locale}${href}` : href} className={className}>{children}</a>
  ),
}));

vi.mock("@/lib/api", () => ({
  getProduct: vi.fn(),
  getProducts: vi.fn(),
  getTaxonomy: vi.fn(async () => ({ product_types: [], categories: [], labels: [] })),
  getLegalIdentity: vi.fn(async () => ({
    trading_name: "Atelier Marie",
    legal_name: "Atelier Marie OOD",
    country: "Bulgaria",
    geographic_address: "1 Candle Street, Sofia, Bulgaria",
    contact_email: "contacts@theateliermarie.com",
    registration_number: "123456789",
    vat_number: "not VAT registered",
    responsible_party_name: "Atelier Marie",
    responsible_party_address: "1 Candle Street, Sofia, Bulgaria",
    responsible_party_email: "contacts@theateliermarie.com",
  })),
}));

vi.mock("next-intl/server", () => ({
  getTranslations: async ({ namespace, locale }: { namespace: string; locale: string }) => {
    const products: Record<string, string> = {
      materials: "Materials & Ingredients",
      craftingTime: "Crafting Time",
      craftingTimeDays: "Lovingly handcrafted over 3 days",
      safetyTitle: "Product safety",
      productIdentifier: "Product identifier",
      responsibleParty: "Responsible party",
      responsiblePartyAddress: "Address",
      responsiblePartyEmail: "Contact email",
      safetyWarnings: "Safety warnings",
      careInstructions: "Care and use instructions",
      faqLinksTitle: "Helpful links",
      faqCare: "Candle Care",
      faqCustom: "Custom Orders",
      faqShipping: "Shipping & Returns",
    };
    const messages = locale === "bg" ? bgMessages.products : enMessages.products;
    return (key: string) => (namespace === "products" ? products[key] ?? messages[key as keyof typeof messages] ?? key : key);
  },
}));

vi.mock("@/components/products/ProductGallery", () => ({
  ProductGallery: () => <div data-testid="product-gallery" />,
}));

vi.mock("@/components/products/PriceDisplay", () => ({
  PriceDisplay: () => <span>€24.00</span>,
}));

vi.mock("@/components/products/AddToCartSection", () => ({
  AddToCartSection: () => <button>Add to Cart</button>,
}));

vi.mock("@/components/cart/AddToCartButton", () => ({
  AddToCartButton: () => <button>Add to Cart</button>,
}));

vi.mock("@/components/commerce/PurchaseAssurance", () => ({
  PurchaseAssurance: () => <section aria-label="Purchase assurance" />,
}));

vi.mock("@/components/products/ProductSocialSection", () => ({
  ProductSocialSection: () => <div data-testid="product-social" />,
}));

vi.mock("@/components/products/ProductRecommendations", () => ({
  ProductRecommendations: () => null,
}));

vi.mock("@/components/products/SaveProductButton", () => ({
  SaveProductButton: () => <button type="button">Save product</button>,
}));

vi.mock("@/components/products/SavedProductFeedback", () => ({
  SavedProductFeedback: () => null,
}));

const mockedGetProduct = vi.mocked(getProduct);

const PRODUCT: ProductResponse = {
  id: "safety-candle",
  name: "Safety Candle",
  description: "A candle with safety text.",
  safety_warnings: "Never leave a burning candle unattended.",
  care_instructions: "Trim wick before each use.",
  materials: "Soy wax",
  days_to_craft: 3,
  price_cents: 2400,
  effective_price_cents: 2400,
  discount_percent: null,
  discount_active: false,
  category: "medium",
  category_name: "Medium",
  product_type: "candles",
  product_type_name: "Candles",
  labels: [],
  images: [],
  video: null,
  primary_image_url: null,
  primary_thumbnail_url: null,
  stock: 5,
  can_order: true,
  available_now: true,
  availability_status: "in_stock",
  ships_when_complete: true,
  is_active: true,
  is_featured: false,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

describe("Product detail safety section", () => {
  it("renders product safety metadata and responsible-party details", async () => {
    mockedGetProduct.mockResolvedValue(PRODUCT);

    const ui = await ProductDetailPage({
      params: Promise.resolve({ id: "safety-candle", locale: "en" }),
    });
    render(ui);

    expect(screen.getByRole("heading", { name: "Product safety" })).toBeInTheDocument();
    expect(screen.getByText("safety-candle")).toBeInTheDocument();
    expect(screen.getByText("Never leave a burning candle unattended.")).toBeInTheDocument();
    expect(screen.getByText("Trim wick before each use.")).toBeInTheDocument();
    expect(screen.getByText("Responsible party")).toBeInTheDocument();
    expect(screen.getByText("Atelier Marie")).toBeInTheDocument();
    expect(screen.getByText("contacts@theateliermarie.com")).toBeInTheDocument();
  });

  it("renders Product and Offer structured data", async () => {
    mockedGetProduct.mockResolvedValue({
      ...PRODUCT,
      primary_image_url: "/static/products/safety-candle.webp",
      images: [
        {
          id: "img-1",
          image_url: "/static/products/safety-candle.webp",
          thumbnail_url: "/static/products/safety-candle-thumb.webp",
          zoom_url: null,
          sort_order: 0,
          is_primary: true,
        },
      ],
    });

    const ui = await ProductDetailPage({
      params: Promise.resolve({ id: "safety-candle", locale: "en" }),
    });
    render(ui);

    const script = document.querySelector('script[type="application/ld+json"]');
    expect(script).toBeInTheDocument();
    const data = JSON.parse(script?.textContent ?? "{}");
    expect(data).toMatchObject({
      "@type": "Product",
      name: "Safety Candle",
      sku: "safety-candle",
      offers: {
        "@type": "Offer",
        price: "24.00",
        priceCurrency: "EUR",
        availability: "https://schema.org/InStock",
      },
    });
    expect(data.image).toContain("https://ateliermarie.com/static/products/safety-candle.webp");
  });
});

describe("Product collection return", () => {
  beforeEach(() => {
    mockedGetProduct.mockResolvedValue(PRODUCT);
    vi.mocked(getProducts).mockClear();
    vi.mocked(getProducts).mockImplementation(async (page = 1, limit = 24) => ({
      products: [PRODUCT], total: 36, page, limit,
    }));
  });

  it.each(["en", "bg"] as const)("preserves committed collection state through the full return route in %s", async (locale) => {
    const messages = locale === "bg" ? bgMessages : enMessages;
    const query = {
      product_type: "candles", category: "medium", labels: "floral,bespoke",
      in_stock: "true", q: "candle & gift + 50% / свещ", sort: "price_asc", page: "3", limit: "12",
    };
    const expectedFilters = {
      product_type: "candles", category: "medium", labels: ["floral", "bespoke"],
      in_stock: true, q: query.q, sort: "price_asc",
    };
    const listing = await ProductsPage({
      params: Promise.resolve({ locale }), searchParams: Promise.resolve(query),
    });
    const { unmount } = render(
      <NextIntlClientProvider locale={locale} messages={messages}>{listing}</NextIntlClientProvider>,
    );
    const productHref = screen.getByRole("link", { name: /Safety Candle/ }).getAttribute("href")!;
    const returnTo = new URL(productHref, "https://ateliermarie.com").searchParams.get("returnTo")!;
    expect(returnTo).toMatch(/^\/products\?/);
    expect(new URL(returnTo, "https://ateliermarie.com").searchParams.get("q")).toBe(query.q);
    expect(getProducts).toHaveBeenLastCalledWith(3, 12, locale, expectedFilters);
    unmount();

    const detail = await ProductDetailPage({
      params: Promise.resolve({ locale, id: PRODUCT.id }), searchParams: Promise.resolve({ returnTo }),
    });
    const detailRender = render(detail);
    const backLink = screen.getByRole("link", { name: messages.products.backToResults });
    expect(backLink).toHaveAttribute("href", `/${locale}${returnTo}`);
    expect(backLink.querySelector("[aria-hidden=true]")).toHaveTextContent("←");
    backLink.focus();
    expect(backLink).toHaveFocus();
    const returnUrl = new URL(backLink.getAttribute("href")!, "https://ateliermarie.com");
    detailRender.unmount();

    const restored = await ProductsPage({
      params: Promise.resolve({ locale }),
      searchParams: Promise.resolve(Object.fromEntries(returnUrl.searchParams)),
    });
    render(<NextIntlClientProvider locale={locale} messages={messages}>{restored}</NextIntlClientProvider>);
    expect(getProducts).toHaveBeenLastCalledWith(3, 12, locale, expectedFilters);
    expect(screen.getByRole("searchbox")).toHaveValue(query.q);
    expect(screen.getByRole("combobox")).toHaveValue("price_asc");
    expect(screen.getByRole("link", { name: /Safety Candle/ })).toHaveAttribute("href", productHref);
  });

  it.each(["en", "bg"] as const)("offers the full collection on a direct visit in %s", async (locale) => {
    render(await ProductDetailPage({ params: Promise.resolve({ locale, id: PRODUCT.id }) }));
    const messages = locale === "bg" ? bgMessages : enMessages;
    expect(screen.getByRole("link", { name: messages.products.browseCollection })).toHaveAttribute("href", `/${locale}/products`);
  });

  it.each([
    "", "https://example.com/products", "//example.com/products", "/checkout",
    "/products/other", "/products#results", "/products?x=\\evil", "/products?x=\n",
    "/products?q=%", "/products?q=%FF", ["/products", "/products?page=2"],
  ])("falls back to the collection for invalid context %j", async (returnTo) => {
    render(await ProductDetailPage({
      params: Promise.resolve({ locale: "en", id: PRODUCT.id }),
      searchParams: Promise.resolve({ returnTo }),
    }));
    expect(screen.getByRole("link", { name: "Browse collection" })).toHaveAttribute("href", "/en/products");
  });

  it("retains a clean product identity when navigation context is present", async () => {
    const props = {
      params: Promise.resolve({ locale: "en" as const, id: PRODUCT.id }),
      searchParams: Promise.resolve({ returnTo: "/products?type=candles&page=2" }),
    };
    const metadata = await generateMetadata(props);
    expect(metadata.alternates?.canonical).toBe("https://ateliermarie.com/en/products/safety-candle");
    render(await ProductDetailPage(props));
    const jsonLd = JSON.parse(document.getElementsByTagName("script")[0]?.textContent ?? "{}");
    expect(jsonLd.offers.url).toBe("https://ateliermarie.com/en/products/safety-candle");
  });
});
