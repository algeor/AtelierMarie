import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { FaqCategoryBrowser } from "@/components/faq/FaqCategoryBrowser";
import type { FaqSectionResponse } from "@/lib/types";

const SECTIONS: FaqSectionResponse[] = [
  { slug: "empty", title: "Empty category", icon: null, items: [] },
  {
    slug: "candles",
    title: "About Our Candles",
    icon: "🕯",
    items: [{ id: 1, question: "Are they handmade?", answer: "Yes, by hand." }],
  },
  {
    slug: "shipping",
    title: "Поръчки, доставка и връщане",
    icon: "📦",
    items: [{ id: 2, question: "Приемате ли връщания?", answer: "Вижте [Условия](/bg/terms#returns)." }],
  },
];

describe("FaqCategoryBrowser", () => {
  it("omits empty categories and selects the first category with answers", () => {
    render(<FaqCategoryBrowser sections={SECTIONS} categoryLabel="FAQ categories" />);

    const categories = screen.getByRole("group", { name: "FAQ categories" });
    expect(within(categories).getAllByRole("button")).toHaveLength(2);
    expect(screen.queryByRole("button", { name: "Empty category" })).not.toBeInTheDocument();
    expect(within(categories).getByRole("button", { pressed: true })).toHaveAccessibleName("About Our Candles");
    expect(screen.getByRole("heading", { name: "About Our Candles" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Приемате ли връщания?" })).not.toBeInTheDocument();
  });

  it("changes the selected category by pointer and keyboard and resets its answers", async () => {
    const user = userEvent.setup();
    render(<FaqCategoryBrowser sections={SECTIONS} categoryLabel="FAQ categories" />);
    const categories = screen.getByRole("group", { name: "FAQ categories" });
    const candles = within(categories).getByRole("button", { name: "About Our Candles" });
    const shipping = within(categories).getByRole("button", { name: "Поръчки, доставка и връщане" });

    await user.click(screen.getByRole("button", { name: "Are they handmade?" }));
    expect(screen.getByRole("region", { name: "Are they handmade?" })).toBeInTheDocument();
    await user.click(shipping);

    expect(shipping).toHaveAttribute("aria-pressed", "true");
    expect(within(categories).getAllByRole("button", { pressed: true })).toHaveLength(1);
    expect(screen.getByRole("heading", { name: "Поръчки, доставка и връщане" })).toBeInTheDocument();
    expect(document.getElementById(shipping.getAttribute("aria-controls")!)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Are they handmade?" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Приемате ли връщания?" })).toHaveAttribute("aria-expanded", "false");

    await user.tab({ shift: true });
    expect(candles).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(candles).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Are they handmade?" })).toHaveAttribute("aria-expanded", "false");

    await user.tab();
    expect(shipping).toHaveFocus();
    await user.keyboard(" ");
    expect(shipping).toHaveAttribute("aria-pressed", "true");
  });

  it("falls back to an available category when the selected category disappears", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<FaqCategoryBrowser sections={SECTIONS} categoryLabel="FAQ categories" />);
    await user.click(screen.getByRole("button", { name: "Поръчки, доставка и връщане" }));

    rerender(<FaqCategoryBrowser sections={SECTIONS.slice(0, 2)} categoryLabel="FAQ categories" />);

    expect(screen.getByRole("button", { name: "About Our Candles", pressed: true })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "About Our Candles" })).toBeInTheDocument();
  });

  it("renders nothing when no category contains answers", () => {
    const { container } = render(<FaqCategoryBrowser sections={SECTIONS.slice(0, 1)} categoryLabel="FAQ categories" />);
    expect(container).toBeEmptyDOMElement();
  });
});
