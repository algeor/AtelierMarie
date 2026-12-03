import React from "react";
import { screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "../../test-utils";
import { TaxonomyManager } from "@/components/admin/TaxonomyManager";
import { getAdminTaxonomy, updateTaxonomyTerm } from "@/lib/api";
import type { AdminTaxonomyTerm } from "@/lib/types";

vi.mock("@/lib/api", () => ({
  getAdminTaxonomy: vi.fn(), updateTaxonomyTerm: vi.fn(),
  createTaxonomyTerm: vi.fn(), deleteTaxonomyTerm: vi.fn(),
}));
let terms: AdminTaxonomyTerm[];
const slugs = () => screen.getAllByRole("row").slice(1).map((row) =>
  within(row).getAllByRole("cell")[1]!.textContent);

describe("admin product type priority", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    terms = ["boxes", "candles", "souvenirs"].map((slug) => ({
      slug, name_en: slug, name_bg: slug, sort_order: 0, is_active: true,
      product_count: 1, created_at: "2026-01-01", updated_at: "2026-01-01",
    }));
    vi.mocked(getAdminTaxonomy).mockImplementation(async () => [...terms]
      .sort((a, b) => a.sort_order - b.sort_order || a.slug.localeCompare(b.slug))
      .map((term) => ({ ...term })));
    vi.mocked(updateTaxonomyTerm).mockImplementation(async (_kind, slug, patch) => {
      const term = terms.find((item) => item.slug === slug)!;
      Object.assign(term, patch);
      return { ...term };
    });
  });

  it("reorders equal-priority neighbors without displacing a third type", async () => {
    renderWithIntl(<TaxonomyManager kind="product-types" />);
    await waitFor(() => expect(slugs()).toEqual(["boxes", "candles", "souvenirs"]));
    const candleRow = screen.getAllByRole("row")[2]!;
    await userEvent.click(within(candleRow).getByRole("button", { name: "Move up" }));
    await waitFor(() => expect(slugs()).toEqual(["candles", "boxes", "souvenirs"]));
    expect(terms.find((term) => term.slug === "candles")!.sort_order).toBe(0);
    expect(terms.find((term) => term.slug === "boxes")!.sort_order).toBe(1);
    expect(terms.find((term) => term.slug === "souvenirs")!.sort_order).toBe(2);
    expect(screen.getByText(/This order controls how product types appear in the shop/)).toBeInTheDocument();
  });

  it("refreshes the persisted order and reports a failed save", async () => {
    vi.mocked(updateTaxonomyTerm).mockRejectedValueOnce(new Error("save failed"));
    renderWithIntl(<TaxonomyManager kind="product-types" />);
    await waitFor(() => expect(slugs()).toHaveLength(3));
    await userEvent.click(within(screen.getAllByRole("row")[2]!).getByRole("button", { name: "Move up" }));
    await waitFor(() => expect(getAdminTaxonomy).toHaveBeenCalledTimes(2));
    expect(slugs()).toEqual(["boxes", "candles", "souvenirs"]);
    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });
});
