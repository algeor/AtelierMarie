import React from "react";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ProductForm } from "@/components/admin/ProductForm";
import type { AdminProductResponse } from "@/lib/types";
import { renderWithIntl } from "../../test-utils";

vi.mock("next/image", () => ({
  default: ({ src, alt, ...props }: { src: string; alt: string }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} {...props} />
  ),
}));

vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock("@/lib/api", () => ({
  getAdminTaxonomy: vi.fn((kind: string) => {
    const terms = {
      "product-types": [
        {
          slug: "candles",
          name_en: "Candles",
          name_bg: null,
          sort_order: 0,
          is_active: true,
          product_count: 1,
          created_at: "2024-06-01T10:00:00Z",
          updated_at: "2024-06-01T10:00:00Z",
        },
      ],
      categories: [
        {
          slug: "floral",
          name_en: "Floral",
          name_bg: null,
          sort_order: 0,
          is_active: true,
          product_count: 1,
          created_at: "2024-06-01T10:00:00Z",
          updated_at: "2024-06-01T10:00:00Z",
        },
      ],
      labels: [],
    } as const;
    return Promise.resolve(terms[kind as keyof typeof terms] ?? []);
  }),
}));

// Stub the cropper: report a crop area immediately so the confirm button enables.
vi.mock("react-easy-crop", () => ({
  default: ({
    onCropComplete,
  }: {
    onCropComplete?: (a: unknown, b: unknown) => void;
  }) => {
    React.useEffect(() => {
      onCropComplete?.(
        { x: 0, y: 0, width: 100, height: 100 },
        { x: 0, y: 0, width: 100, height: 100 }
      );
    }, [onCropComplete]);
    return <div data-testid="cropper" />;
  },
}));

// Control the framed-blob size the editor exports, per test.
const cropState = vi.hoisted(() => ({ size: 2 * 1024 * 1024 }));
vi.mock("@/lib/cropImage", () => ({
  getCroppedImg: vi.fn(async () => {
    const file = new File(["x"], "cropped.jpg", { type: "image/jpeg" });
    Object.defineProperty(file, "size", { value: cropState.size });
    return file;
  }),
}));

const product: AdminProductResponse = {
  id: "lavender-dreams-300ml",
  name_en: "Lavender Dreams",
  name_bg: null,
  description_en: "Hand-poured soy candle",
  description_bg: null,
  safety_warnings_en: "Never leave unattended.",
  safety_warnings_bg: null,
  care_instructions_en: "Trim wick before use.",
  care_instructions_bg: null,
  materials: "Soy wax",
  days_to_craft: 3,
  price_cents: 3200,
  discount_percent: null,
  discount_starts_at: null,
  discount_ends_at: null,
  effective_price_cents: 3200,
  discount_active: false,
  category: "Floral",
  product_type: "candles",
  labels: [],
  images: [
    {
      id: "img-1",
      image_url: "/static/products/lavender.webp",
      thumbnail_url: "/static/products/lavender-thumb.webp",
      zoom_url: null,
      sort_order: 0,
      is_primary: true,
    },
  ],
  video: null,
  primary_image_url: "/static/products/lavender.webp",
  primary_thumbnail_url: "/static/products/lavender-thumb.webp",
  stock: 24,
  weight_grams: 300,
  is_active: true,
  is_featured: false,
  translation_stale_bg: false,
  translation_stale_en: false,
  created_at: "2024-06-01T10:00:00Z",
  updated_at: "2024-06-01T10:00:00Z",
};

function sizedImage(size: number): File {
  const file = new File(["x"], "candle.jpg", { type: "image/jpeg" });
  Object.defineProperty(file, "size", { value: size });
  return file;
}

function renderForm(onSubmit = vi.fn()) {
  return renderWithIntl(
    <ProductForm product={product} onSubmit={onSubmit} submitLabel="Save" />
  );
}

/** Select a file, then confirm the crop editor with the configured output size. */
async function selectAndFrame(input: HTMLInputElement, file: File, framedSize?: number) {
  if (framedSize !== undefined) cropState.size = framedSize;
  fireEvent.change(input, { target: { files: [file] } });
  const useImage = await screen.findByRole("button", { name: "Use image" });
  fireEvent.click(useImage);
}

describe("ProductForm image crop editor", () => {
  it("opens the crop editor on selection and commits the framed image", async () => {
    cropState.size = 2 * 1024 * 1024;
    renderForm();

    const input = screen.getByLabelText("Product images", { selector: "input" }) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [sizedImage(2 * 1024 * 1024)] } });

    // Editor appears; image is not committed until confirmed.
    expect(await screen.findByRole("dialog", { name: "Adjust image" })).toBeInTheDocument();
    expect(screen.queryByText("1 file(s) selected")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Use image" }));

    await waitFor(() => expect(screen.getByText("1 file(s) selected")).toBeInTheDocument());
  });

  it("discards the file when the editor is cancelled", async () => {
    renderForm();

    const input = screen.getByLabelText("Product images", { selector: "input" }) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [sizedImage(2 * 1024 * 1024)] } });

    const dialog = await screen.findByRole("dialog", { name: "Adjust image" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));

    expect(screen.queryByRole("dialog", { name: "Adjust image" })).not.toBeInTheDocument();
    expect(screen.queryByText("1 file(s) selected")).not.toBeInTheDocument();
  });

  it("blocks originals over 25MB before the editor opens", () => {
    renderForm();

    const input = screen.getByLabelText("Product images", { selector: "input" }) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [sizedImage(26 * 1024 * 1024)] } });

    expect(screen.getByText("Image must be 25 MB or smaller")).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Adjust image" })).not.toBeInTheDocument();
  });

  it("warns before adding a framed image between 15 and 25MB", async () => {
    renderForm();

    const input = screen.getByLabelText("Product images", { selector: "input" }) as HTMLInputElement;
    await selectAndFrame(input, sizedImage(2 * 1024 * 1024), 16 * 1024 * 1024);

    const dialog = await screen.findByRole("dialog", { name: "Large image" });
    expect(dialog).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByText("1 file(s) selected")).not.toBeInTheDocument();

    await selectAndFrame(input, sizedImage(2 * 1024 * 1024), 16 * 1024 * 1024);
    fireEvent.click(
      within(await screen.findByRole("dialog", { name: "Large image" })).getByRole("button", {
        name: "Add anyway",
      })
    );
    expect(screen.getByText("1 file(s) selected")).toBeInTheDocument();
  });

  it("blocks a framed image over 25MB", async () => {
    renderForm();

    const input = screen.getByLabelText("Product images", { selector: "input" }) as HTMLInputElement;
    await selectAndFrame(input, sizedImage(2 * 1024 * 1024), 26 * 1024 * 1024);

    await waitFor(() =>
      expect(screen.getByText("Image must be 25 MB or smaller")).toBeInTheDocument()
    );
    expect(screen.queryByText("1 file(s) selected")).not.toBeInTheDocument();
  });

  it("submits the framed image in image_files", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    renderForm(onSubmit);

    const input = screen.getByLabelText("Product images", { selector: "input" }) as HTMLInputElement;
    await selectAndFrame(input, sizedImage(2 * 1024 * 1024), 2 * 1024 * 1024);
    await waitFor(() => expect(screen.getByText("1 file(s) selected")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0]![0].image_files).toHaveLength(1);
  });

  it("submits localized safety metadata", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    renderForm(onSubmit);

    fireEvent.change(screen.getByLabelText("Safety warnings (English)"), {
      target: { value: "Keep away from curtains." },
    });
    fireEvent.change(screen.getByLabelText("Care instructions (Bulgarian)"), {
      target: { value: "Подрязвайте фитила." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0]![0]).toEqual(
      expect.objectContaining({
        safety_warnings_en: "Keep away from curtains.",
        safety_warnings_bg: "",
        care_instructions_en: "Trim wick before use.",
        care_instructions_bg: "Подрязвайте фитила.",
      })
    );
  });

  it("blocks active products without a product image", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    renderWithIntl(
      <ProductForm
        product={{ ...product, images: [], primary_image_url: null, primary_thumbnail_url: null, is_active: true }}
        onSubmit={onSubmit}
        submitLabel="Save"
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findAllByText("Active products need at least one product image.")).not.toHaveLength(0);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("blocks direct stock edits for ledger-managed products", async () => {
    renderWithIntl(
      <ProductForm
        product={{
          ...product,
          ledger_managed: true,
          inventory_mode: "ledger_managed",
          stock_source: "inventory_ledger",
          inventory_links: {
            movements_href: "/admin/inventory/movements?item_type=finished_good&item_id=lavender-dreams-300ml",
            valuation_href: "/admin/inventory/valuation/layers?item_type=finished_good&item_id=lavender-dreams-300ml",
            cogs_href: null,
            exceptions_href: null,
          },
        }}
        onSubmit={vi.fn()}
        submitLabel="Save"
      />
    );

    expect(screen.getByLabelText("Stock")).toBeDisabled();
    expect(screen.getByText(/Stock is controlled in the Stock area/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Movements" })).toHaveAttribute(
      "href",
      expect.stringContaining("/admin/inventory/movements")
    );
  });
});

describe("ProductForm error summary", () => {
  it("focuses ordered errors and links to custom controls without losing corrections", async () => {
    const onSubmit = vi.fn();
    const { container } = renderWithIntl(<ProductForm onSubmit={onSubmit} submitLabel="Create Product" />);
    await screen.findByRole("option", { name: "Candles" });
    fireEvent.submit(container.querySelector("form")!);
    const summary = screen.getByRole("heading", { name: "Please correct the following errors" }).parentElement!;
    expect(summary).toHaveFocus();
    const links = within(summary).getAllByRole("link");
    expect(links[0]).toHaveAttribute("href", "#id");
    expect(links[1]).toHaveAttribute("href", "#name_en");
    fireEvent.click(within(summary).getByRole("link", { name: /Product type:/ }));
    expect(screen.getByLabelText("Product type")).toHaveFocus();
    fireEvent.change(screen.getByLabelText("Product type"), { target: { value: "candles" } });
    expect(screen.getByLabelText("Product type")).toHaveFocus();
    expect(within(summary).queryByRole("link", { name: /Product type:/ })).not.toBeInTheDocument();
    fireEvent.click(within(summary).getByRole("link", { name: /Product images:/ }));
    expect(document.getElementById("product-images-group")).toHaveFocus();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("submits visible price and weight before blur and preserves fields on save failure", async () => {
    const onSubmit = vi.fn().mockRejectedValue(new Error("offline"));
    const { container } = renderWithIntl(<ProductForm product={product} onSubmit={onSubmit} submitLabel="Save Changes" />);
    await screen.findByRole("option", { name: "Candles" });
    fireEvent.change(screen.getByLabelText("Price (EUR)"), { target: { value: "45.25" } });
    fireEvent.change(screen.getByLabelText("Weight (grams)"), { target: { value: "456" } });
    fireEvent.submit(container.querySelector("form")!);
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ price_cents: 4525, weight_grams: 456 })));
    expect(await screen.findByRole("alert")).toHaveTextContent("Failed to save product");
    expect(screen.getByLabelText("Price (EUR)")).toHaveValue(45.25);
    expect(screen.getByLabelText("Weight (grams)")).toHaveValue(456);
  });

  it("blocks fractional numeric values and revalidates discount windows", async () => {
    const onSubmit = vi.fn();
    const { container } = renderWithIntl(<ProductForm product={product} onSubmit={onSubmit} submitLabel="Save Changes" />);
    await screen.findByRole("option", { name: "Candles" });
    fireEvent.change(screen.getByLabelText("Weight (grams)"), { target: { value: "2.9" } });
    fireEvent.submit(container.querySelector("form")!);
    expect(screen.getByLabelText("Weight (grams)")).toHaveAttribute("aria-invalid", "true");
    expect(onSubmit).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Weight (grams)"), { target: { value: "300" } });
    fireEvent.change(screen.getByLabelText("Discount %"), { target: { value: "10" } });
    fireEvent.change(screen.getByLabelText("Starts at"), { target: { value: "2026-12-04T12:00" } });
    fireEvent.change(screen.getByLabelText("Ends at"), { target: { value: "2026-12-03T12:00" } });
    expect(screen.getByLabelText("Starts at")).toHaveAttribute("aria-invalid", "true");
    fireEvent.change(screen.getByLabelText("Ends at"), { target: { value: "2026-12-05T12:00" } });
    expect(screen.getByLabelText("Starts at")).not.toHaveAttribute("aria-invalid");
  });
});
