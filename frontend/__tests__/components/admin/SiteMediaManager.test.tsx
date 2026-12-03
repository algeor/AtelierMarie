import React from "react";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "../../test-utils";
import { SiteMediaManager } from "@/components/admin/SiteMediaManager";
import type { AboutItemAdmin, AboutSectionAdmin, SiteMediaAssetAdmin } from "@/lib/types";
import { getAdminAbout, getAdminHome, getAdminSiteMedia, updateAboutItem, clearSiteMediaImage, clearAboutItemImage, uploadAboutItemImage, uploadSiteMediaImage } from "@/lib/api";

vi.mock("next/image", () => ({ default: ({ fill: _fill, ...props }: React.ImgHTMLAttributes<HTMLImageElement> & { fill?: boolean }) => <img {...props} /> }));
vi.mock("react-easy-crop", () => ({
  default: ({ onCropComplete }: { onCropComplete: (area: object, pixels: object) => void }) => <button onClick={() => onCropComplete({}, { x: 0, y: 0, width: 100, height: 100 })}>Set crop coordinates</button>,
}));
vi.mock("@/lib/cropImage", () => ({ getCroppedImg: vi.fn(async () => new File(["crop"], "cropped.jpg", { type: "image/jpeg" })) }));
vi.mock("@/lib/api", () => ({
  getAdminAbout: vi.fn(), getAdminHome: vi.fn(), getAdminSiteMedia: vi.fn(), updateAboutItem: vi.fn(),
  clearSiteMediaImage: vi.fn(), clearAboutItemImage: vi.fn(), clearAboutSectionImage: vi.fn(), clearHomeSectionImage: vi.fn(),
  uploadAboutItemImage: vi.fn(), uploadAboutSectionImage: vi.fn(), uploadHomeSectionImage: vi.fn(), uploadSiteMediaImage: vi.fn(),
}));

const asset: SiteMediaAssetAdmin = {
  key: "home_hero", label: "English backend label", description: "English backend description",
  default_url: null, image_id: "asset-img", image_url: "/asset.jpg", thumbnail_url: "/asset.jpg", zoom_url: null, effective_url: "/asset.jpg", updated_at: "2026-12-03",
};
function item(id: number, title: string): AboutItemAdmin {
  return { id, section: "collections", title_en: title, title_bg: null, text_en: "Stored description", text_bg: null, image_id: "img-" + id, image: "/item.jpg", link_href: null, sort_order: id, is_published: true, created_at: "2026-12-03", updated_at: "2026-12-03" };
}
const first = item(1, "First card");
const second = item(2, "Second card");
const section: AboutSectionAdmin = {
  slug: "collections", type: "collections", heading_en: "Collections", heading_bg: null, subheading_en: null, subheading_bg: null, body_en: null, body_bg: null, cta_label_en: null, cta_label_bg: null, cta_href: null, image_id: null, image: null, sort_order: 0, is_published: true, created_at: "2026-12-03", updated_at: "2026-12-03", items: [first, second],
};
function card(name: string) {
  return within(screen.getByRole("heading", { name: "Collection card: " + name }).closest("article")!);
}

describe("SiteMediaManager", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getAdminSiteMedia).mockResolvedValue({ assets: [structuredClone(asset)] });
    vi.mocked(getAdminHome).mockResolvedValue({ sections: [] });
    vi.mocked(getAdminAbout).mockResolvedValue({ sections: [structuredClone(section)] });
    vi.mocked(clearSiteMediaImage).mockResolvedValue({ ...asset, image_id: null, image_url: null, thumbnail_url: null, effective_url: null });
    vi.mocked(clearAboutItemImage).mockResolvedValue({ ...first, image: null });
    vi.mocked(uploadAboutItemImage).mockResolvedValue({ ...first, image: "/new.jpg" });
    vi.mocked(updateAboutItem).mockImplementation(async (_slug, id, draft) => ({ ...(id === 1 ? first : second), ...draft }));
  });

  it("preserves drafts in both cards across an unrelated image action without refreshing content", async () => {
    const user = userEvent.setup();
    renderWithIntl(<SiteMediaManager />);
    await screen.findByRole("heading", { name: "Collection card: First card" });
    fireEvent.change(card("First card").getByRole("textbox", { name: "Name (English)" }), { target: { value: "Unsaved first" } });
    fireEvent.change(card("Second card").getByRole("textbox", { name: "Name (English)" }), { target: { value: "Unsaved second" } });
    await user.click(screen.getByRole("button", { name: "Clear Homepage hero image" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Image cleared: Homepage hero image.");
    expect(card("First card").getByRole("textbox", { name: "Name (English)" })).toHaveValue("Unsaved first");
    expect(card("Second card").getByRole("textbox", { name: "Name (English)" })).toHaveValue("Unsaved second");
    expect(updateAboutItem).not.toHaveBeenCalled();
    expect(getAdminAbout).toHaveBeenCalledTimes(1);
    expect(getAdminHome).toHaveBeenCalledTimes(1);
    expect(getAdminSiteMedia).toHaveBeenCalledTimes(1);
  });

  it("preserves input typed during saving and guards other mutations while it is pending", async () => {
    let finish!: (value: AboutItemAdmin) => void;
    vi.mocked(updateAboutItem).mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    renderWithIntl(<SiteMediaManager />);
    await screen.findByRole("heading", { name: "Collection card: First card" });
    const field = card("First card").getByRole("textbox", { name: "Name (English)" });
    fireEvent.change(field, { target: { value: "  Submitted  " } });
    const save = card("First card").getByRole("button", { name: "Save text" });
    fireEvent.click(save);
    fireEvent.click(save);
    expect(updateAboutItem).toHaveBeenCalledTimes(1);
    expect(updateAboutItem).toHaveBeenCalledWith("collections", 1, expect.objectContaining({ title_en: "Submitted" }));
    expect(field).not.toBeDisabled();
    expect(card("Second card").getByRole("button", { name: "Save text" })).toBeDisabled();
    expect(screen.getByLabelText("Upload image: Homepage hero image")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Clear Homepage hero image" })).toBeDisabled();
    fireEvent.change(field, { target: { value: "Typed during save" } });
    await act(async () => finish({ ...first, title_en: "Submitted" }));
    expect(field).toHaveValue("Typed during save");
    expect(screen.getByRole("status")).toHaveTextContent("Submitted card text saved: First card.");
    expect(card("Second card").getByRole("button", { name: "Save text" })).toBeEnabled();
  });

  it("retains text and clears stale success after a failed save, then allows retry", async () => {
    const user = userEvent.setup();
    renderWithIntl(<SiteMediaManager />);
    await screen.findByRole("heading", { name: "Collection card: First card" });
    await user.click(screen.getByRole("button", { name: "Clear Homepage hero image" }));
    expect(await screen.findByRole("status")).toBeInTheDocument();
    vi.mocked(updateAboutItem).mockRejectedValueOnce(new Error("Server unavailable"));
    fireEvent.change(card("First card").getByRole("textbox", { name: "Name (English)" }), { target: { value: "Retain me" } });
    await user.click(card("First card").getByRole("button", { name: "Save text" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not save this change");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(card("First card").getByRole("textbox", { name: "Name (English)" })).toHaveValue("Retain me");
    await user.click(card("First card").getByRole("button", { name: "Save text" }));
    expect(await screen.findByRole("heading", { name: "Collection card: Retain me" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("cancels cropping with Escape without uploading and restores the file control", async () => {
    const user = userEvent.setup();
    renderWithIntl(<SiteMediaManager />);
    const input = await screen.findByLabelText("Upload image: Homepage hero image");
    await user.upload(input, new File(["image"], "selected.png", { type: "image/png" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(input).toHaveFocus();
    expect(uploadSiteMediaImage).not.toHaveBeenCalled();
  });

  it("updates only an uploaded image and keeps the card text draft", async () => {
    const user = userEvent.setup();
    renderWithIntl(<SiteMediaManager />);
    await screen.findByRole("heading", { name: "Collection card: First card" });
    fireEvent.change(card("First card").getByRole("textbox", { name: "Name (English)" }), { target: { value: "Unsent title" } });
    const input = screen.getByLabelText("Upload image: Collection card: First card");
    await user.upload(input, new File(["image"], "selected.png", { type: "image/png" }));
    await user.click(screen.getByRole("button", { name: "Set crop coordinates" }));
    await user.click(screen.getByRole("button", { name: "Use image" }));
    await waitFor(() => expect(uploadAboutItemImage).toHaveBeenCalledWith("collections", 1, expect.any(File)));
    expect(card("First card").getByRole("textbox", { name: "Name (English)" })).toHaveValue("Unsent title");
    expect(updateAboutItem).not.toHaveBeenCalled();
    expect(await screen.findByRole("status")).toHaveTextContent("Image updated: First card.");
    await waitFor(() => expect(input).toHaveFocus());
  });

  it("localizes Bulgarian chrome and media metadata, with distinct language names and IDs", async () => {
    renderWithIntl(<SiteMediaManager />, { locale: "bg" });
    expect(await screen.findByRole("heading", { name: "Основно изображение на началната страница" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Снимки на сайта" })).toBeInTheDocument();
    expect(screen.queryByText("English backend label")).not.toBeInTheDocument();
    expect(screen.getAllByRole("group", { name: "Английски" })).toHaveLength(2);
    expect(screen.getAllByRole("textbox", { name: "Име (български)" })).toHaveLength(2);
    const inputs = Array.from(document.querySelectorAll("input[id], textarea[id]"));
    expect(new Set(inputs.map((input) => input.id)).size).toBe(inputs.length);
  });
});
