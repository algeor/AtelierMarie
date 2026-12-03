import React from "react";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import enMessages from "@/messages/en.json";
import bgMessages from "@/messages/bg.json";
import type { HomeSection, ProductResponse } from "@/lib/types";
import { getHome, getProducts, getPublicSiteMedia } from "@/lib/api";
import HomePage, { generateMetadata } from "@/app/[locale]/page";
import { getLocalizedAlternates } from "@/lib/seo";

vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, href, className }: { children: React.ReactNode; href: string; className?: string }) => (
    <a href={href} className={className}>{children}</a>
  ),
}));

vi.mock("@/lib/api", () => ({
  getHome: vi.fn(),
  getProducts: vi.fn(),
  getPublicSiteMedia: vi.fn(),
}));

vi.mock("@/components/products/HeroSection", () => ({
  HeroSection: () => <section data-testid="home-hero" />,
}));

vi.mock("@/components/rebrand", () => ({
  CategoryLineArt: ({ title }: { title: string }) => <svg role="img" aria-label={title} />,
}));

vi.mock("next-intl/server", () => ({
  getTranslations: async ({ namespace, locale = "en" }: { namespace: string; locale?: string }) => {
    const catalogue = locale === "bg" ? bgMessages : enMessages;
    const messages = (catalogue as Record<string, unknown>)[namespace] as Record<string, unknown>;
    return (key: string, values?: Record<string, unknown>) => {
      const resolved = key.split(".").reduce<unknown>((current, part) => {
        if (!current || typeof current !== "object") return undefined;
        return (current as Record<string, unknown>)[part];
      }, messages);
      if (key === "categoryCta") return `Browse ${values?.count ?? 0} pieces`;
      return typeof resolved === "string" ? resolved : key;
    };
  },
}));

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
    category: null,
    category_name: null,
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

const mockedGetProducts = vi.mocked(getProducts);
const mockedGetHome = vi.mocked(getHome);
const mockedGetPublicSiteMedia = vi.mocked(getPublicSiteMedia);

function section(overrides: Partial<HomeSection>): HomeSection {
  return {
    slug: "hero",
    type: "hero",
    heading: "Atelier Marie",
    subheading: "Hand-poured",
    body: "Soft candles.",
    cta: { label: "Shop Collection", href: "/products" },
    image: null,
    items: [],
    ...overrides,
  };
}

describe("homepage metadata", () => {
  it.each(["en", "bg"] as const)("localizes the page and social metadata for %s", async (locale) => {
    const messages = locale === "bg" ? bgMessages.home : enMessages.home;
    const metadata = await generateMetadata({ params: Promise.resolve({ locale }) });

    expect(metadata.title).toEqual({ absolute: messages.metaTitle });
    expect(metadata.description).toBe(messages.metaDescription);
    expect(metadata.alternates).toEqual(getLocalizedAlternates(locale, ""));
    expect(metadata.openGraph).toMatchObject({
      title: messages.metaTitle,
      description: messages.metaDescription,
      locale,
      alternateLocale: [locale === "en" ? "bg" : "en"],
      url: getLocalizedAlternates(locale, "").canonical,
    });
    expect(metadata.twitter).toMatchObject({
      card: "summary_large_image",
      title: messages.metaTitle,
      description: messages.metaDescription,
    });
  });
});

describe("homepage rebrand", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedGetPublicSiteMedia.mockResolvedValue({
      assets: {
        home_hero: null,
        home_hero_fallback: "/rebrand/error-candle.webp",
        home_text_image_fallback: "/rebrand/error-candle.webp",
        home_collections_fallback: "/rebrand/error-candle.webp",
        atelier_hero_fallback: "/rebrand/error-candle.webp",
        atelier_story_fallback: "/rebrand/error-candle.webp",
        atelier_atelier_fallback: "/rebrand/error-candle.webp",
        atelier_collections_fallback: "/rebrand/error-candle.webp",
        atelier_process_fallback: "/rebrand/error-candle.webp",
        error_page_image: "/rebrand/error-candle.webp",
        page_background: "/rebrand/watercolor-page-bg.webp",
      },
    });
    mockedGetHome.mockResolvedValue({
      sections: [
        section({ slug: "hero", type: "hero" }),
        section({
          slug: "categories",
          type: "category_links",
          heading: "Choose a handmade category",
          subheading: "Shop by mood",
          body: "Discover our current handmade collections.",
          cta: null,
        }),
      ],
    });
  });

  it("renders landing categories only when matching products exist", async () => {
    mockedGetProducts.mockResolvedValue({
      products: [
        product({ id: "rose-candle", name: "Rose Candle", product_type: "candles", product_type_name: "Candles" }),
        product({ id: "gift-box", name: "Personal gift box", product_type: "boxes", product_type_name: "Boxes" }),
        product({ id: "room-spray", name: "Room Spray", product_type: "sprays", product_type_name: "Sprays" }),
      ],
      total: 3,
      page: 1,
      limit: 100,
    });

    const ui = await HomePage({ params: Promise.resolve({ locale: "en" }) });
    render(ui);

    expect(screen.getByTestId("home-hero")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Candles/ })).toHaveAttribute("href", "/products?type=candles");
    expect(screen.getByRole("link", { name: /Custom boxes/ })).toHaveAttribute("href", "/products?type=boxes");
    expect(screen.queryByRole("link", { name: /Christmas balls/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Notebooks/ })).not.toBeInTheDocument();
  });
});
