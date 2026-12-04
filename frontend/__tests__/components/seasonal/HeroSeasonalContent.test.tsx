import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import enMessages from "@/messages/en.json";
import { HeroSection } from "@/components/products/HeroSection";
import type { HomeSection } from "@/lib/types";

const config = vi.hoisted(() => ({ enabled: true }));
vi.mock("@/lib/christmas", () => ({ get CHRISTMAS_ENABLED() { return config.enabled; }, CHRISTMAS_COLLECTION_HREF: "/products?labels=christmas" }));
vi.mock("next-intl/server", () => ({ getTranslations: async (namespace: string) => (key: string) => namespace === "christmas" ? enMessages.christmas[key as keyof typeof enMessages.christmas] : key }));
vi.mock("@/i18n/navigation", () => ({ Link: ({ children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => <a {...props}>{children}</a> }));
vi.mock("@/components/seasonal/ChristmasEntrance", () => ({ ChristmasEntrance: () => <div data-testid="entrance" /> }));
vi.mock("@/components/products/ProductImage", () => ({ ProductImage: ({ imageUrl, name }: { imageUrl: string; name: string }) => <img src={imageUrl} alt={name} /> }));

const section: HomeSection = {
  slug: "hero", type: "hero", heading: "Our own collection headline",
  subheading: "Our own introduction", body: "The merchant's existing description.",
  cta: { label: "Explore the collection", href: "/products?type=candles" },
  image: "/managed-hero.webp", items: [],
};

describe("seasonal hero content preservation", () => {
  it.each([true, false])("shows seasonal copy reversibly and preserves imagery and destination with decorations %s", async (enabled) => {
    config.enabled = enabled;
    const original = { ...section };
    const view = render(await HeroSection({ section }));
    if (enabled) {
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Small treasures.");
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Warm Christmas");
      expect(screen.getByText(enMessages.christmas.heroDescription)).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Christmas Collection" })).toHaveAttribute("href", "/products?labels=christmas");
    } else {
      expect(screen.queryByRole("link", { name: "Christmas Collection" })).toBeNull();
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(section.heading);
      expect(screen.getByText(section.subheading!)).toBeInTheDocument();
      expect(screen.getByText(section.body!)).toBeInTheDocument();
    }
    expect(section).toEqual(original);
    expect(screen.getByRole("link", { name: section.cta!.label })).toHaveAttribute("href", section.cta!.href);
    expect(screen.getByRole("img", { name: "heroMediaFallback" })).toHaveAttribute("src", "/managed-hero.webp");
    expect(!!screen.queryByTestId("entrance")).toBe(enabled);
    expect(view.container.querySelector('img[src*="fitted-santa-hat"]')).toBeNull();
    expect(!!view.container.querySelector('img[src*="ornaments"]')).toBe(enabled);
  });
});
