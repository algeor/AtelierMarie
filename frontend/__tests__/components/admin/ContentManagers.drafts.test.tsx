import React from "react";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "../../test-utils";
import { HomeAdminManager } from "@/components/admin/HomeAdminManager";
import { AtelierAdminManager } from "@/components/admin/AtelierAdminManager";
import type { HomeSectionAdmin, AboutSectionAdmin, HomeItemAdmin, AboutItemAdmin } from "@/lib/types";
import * as api from "@/lib/api";

const navigation = vi.hoisted(() => ({ query: new URLSearchParams() }));
vi.mock("next/navigation", () => ({ useSearchParams: () => navigation.query }));
vi.mock("@/i18n/navigation", () => ({ Link: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("@/lib/api", () => ({
  getAdminHome: vi.fn(), updateHomeSection: vi.fn(), updateHomeItem: vi.fn(), createHomeItem: vi.fn(), deleteHomeItem: vi.fn(),
  setHomeSectionPublished: vi.fn(), setHomeItemPublished: vi.fn(), reorderHomeSections: vi.fn(), reorderHomeItems: vi.fn(),
  uploadHomeSectionImage: vi.fn(), clearHomeSectionImage: vi.fn(), uploadHomeItemImage: vi.fn(), clearHomeItemImage: vi.fn(),
  getAdminAbout: vi.fn(), getTaxonomy: vi.fn(), updateAboutSection: vi.fn(), updateAboutItem: vi.fn(), createAboutItem: vi.fn(), deleteAboutItem: vi.fn(),
  setAboutSectionPublished: vi.fn(), setAboutItemPublished: vi.fn(), reorderAboutSections: vi.fn(), reorderAboutItems: vi.fn(),
  uploadAboutSectionImage: vi.fn(), clearAboutSectionImage: vi.fn(), uploadAboutItemImage: vi.fn(), clearAboutItemImage: vi.fn(),
}));

type Section = HomeSectionAdmin & AboutSectionAdmin;
type Item = HomeItemAdmin & AboutItemAdmin;
const now = "2026-01-01T00:00:00Z";
function item(id = 1): Item {
  return { id, section: "cards", title_en: "First card", title_bg: "Първа карта", text_en: "Card text", text_bg: "Текст", link_href: null, image_id: null, image: null, sort_order: id - 1, is_published: true, created_at: now, updated_at: now };
}
function sections(): Section[] {
  const hero: Section = { slug: "hero", type: "hero", heading_en: "Hero heading", heading_bg: "Заглавие", subheading_en: null, subheading_bg: null, body_en: "Hero body", body_bg: "Съдържание", cta_label_en: null, cta_label_bg: null, cta_href: null, image_id: null, image: "/hero.jpg", sort_order: 0, is_published: true, created_at: now, updated_at: now, items: [] };
  return [hero, { ...hero, slug: "cards", type: "cards", heading_en: "Cards section", sort_order: 1, items: [item(), { ...item(2), title_en: "Second card" }] }];
}
function deferred<T>() { let resolve!: (value: T) => void; let reject!: (reason: Error) => void; const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; }
const cases = [
  { name: "Homepage", Manager: HomeAdminManager, load: api.getAdminHome, save: api.updateHomeSection, hide: api.setHomeSectionPublished, clear: api.clearHomeSectionImage, order: api.reorderHomeSections, itemSave: api.updateHomeItem, itemHide: api.setHomeItemPublished, itemOrder: api.reorderHomeItems, itemClear: api.clearHomeItemImage, create: api.createHomeItem, remove: api.deleteHomeItem },
  { name: "Atelier", Manager: AtelierAdminManager, load: api.getAdminAbout, save: api.updateAboutSection, hide: api.setAboutSectionPublished, clear: api.clearAboutSectionImage, order: api.reorderAboutSections, itemSave: api.updateAboutItem, itemHide: api.setAboutItemPublished, itemOrder: api.reorderAboutItems, itemClear: api.clearAboutItemImage, create: api.createAboutItem, remove: api.deleteAboutItem },
];

for (const c of cases) describe(c.name + " draft protection", () => {
  beforeEach(() => {
    vi.resetAllMocks(); navigation.query = new URLSearchParams();
    vi.mocked(c.load).mockResolvedValue({ sections: sections() });
    vi.mocked(api.getTaxonomy).mockResolvedValue({ product_types: [], categories: [], labels: [] });
    vi.mocked(c.hide).mockImplementation(async (slug, is_published) => ({ ...sections().find(s => s.slug === slug)!, is_published }));
    vi.mocked(c.save).mockImplementation(async (slug, data) => ({ ...sections().find(s => s.slug === slug)!, ...data }));
    vi.mocked(c.clear).mockImplementation(async (slug) => ({ ...sections().find(s => s.slug === slug)!, image: null }));
    vi.mocked(c.order).mockImplementation(async (slugs) => slugs.map((slug, sort_order) => ({ ...sections().find(s => s.slug === slug)!, sort_order })));
    vi.mocked(c.itemSave).mockImplementation(async (_slug, id, data) => ({ ...item(id), ...data }));
    vi.mocked(c.itemHide).mockImplementation(async (_slug, id, is_published) => ({ ...item(id), is_published }));
    vi.mocked(c.itemOrder).mockImplementation(async (_slug, ids) => ids.map((id, sort_order) => ({ ...item(id), sort_order })));
    vi.mocked(c.itemClear).mockImplementation(async (_slug, id) => ({ ...item(id), image: null, image_id: null }));
    vi.mocked(c.create).mockImplementation(async (_slug, data) => ({ ...item(99), ...data }));
    vi.mocked(c.remove).mockResolvedValue(undefined);
  });
  async function mount(locale: "en" | "bg" = "en") { renderWithIntl(<c.Manager />, { locale }); await screen.findByLabelText(locale === "en" ? "Heading (English)" : "Заглавие (английски)"); }
  function editHeading(value: string) { fireEvent.change(screen.getByLabelText("Heading (English)"), { target: { value } }); }
  async function openItems() { fireEvent.click(screen.getByRole("button", { name: /Cards section/ })); fireEvent.click(screen.getByRole("tab", { name: "Items" })); }

  it("hiding preserves unsaved heading and sends only visibility", async () => {
    await mount(); editHeading("Unsaved heading");
    fireEvent.click(screen.getByRole("button", { name: "Hide section" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Section hidden.");
    expect(screen.getByLabelText("Heading (English)")).toHaveValue("Unsaved heading");
    expect(c.hide).toHaveBeenCalledWith("hero", false); expect(c.save).not.toHaveBeenCalled(); expect(c.load).toHaveBeenCalledTimes(1);
  });
  it("preserves drafts through image clearing and section reorder", async () => {
    await mount(); editHeading("Keep this draft");
    fireEvent.click(screen.getByRole("button", { name: c.name === "Homepage" ? "Clear" : "Clear image" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Image updated."));
    expect(screen.getByLabelText("Heading (English)")).toHaveValue("Keep this draft");
    fireEvent.click(screen.getByRole("button", { name: "Move down" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Order saved."));
    expect(screen.getByLabelText("Heading (English)")).toHaveValue("Keep this draft");
    expect(c.load).toHaveBeenCalledTimes(1);
  });
  it("retains input typed while saving and blocks overlapping writes", async () => {
    await mount(); const pending = deferred<Section>(); vi.mocked(c.save).mockReturnValueOnce(pending.promise);
    editHeading("Submitted"); fireEvent.click(screen.getByRole("button", { name: "Save content" }));
    expect(screen.getByRole("button", { name: "Hide section" })).toBeDisabled();
    editHeading("Newer local edit");
    fireEvent.click(screen.getByRole("button", { name: "Hide section" }));
    await act(async () => pending.resolve({ ...sections()[0]!, heading_en: "Submitted" }));
    expect(c.save).toHaveBeenCalledTimes(1); expect(c.hide).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Heading (English)")).toHaveValue("Newer local edit");
    expect(screen.getByRole("status")).toHaveTextContent("Section content saved.");
  });
  it("clears stale success on failure, retains text and allows retry", async () => {
    await mount(); fireEvent.click(screen.getByRole("button", { name: "Save content" })); await screen.findByRole("status");
    editHeading("Retry draft"); vi.mocked(c.hide).mockRejectedValueOnce(new Error("network")); fireEvent.click(screen.getByRole("button", { name: "Hide section" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("unsaved text has been kept"); expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Heading (English)")).toHaveValue("Retry draft"); expect(screen.getByRole("button", { name: "Hide section" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Save content" })); await screen.findByRole("status"); expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
  it("keeps local selection after saving when opened from a section link", async () => {
    navigation.query = new URLSearchParams("section=hero&part=content"); await mount();
    fireEvent.click(screen.getByRole("button", { name: /Cards section/ })); editHeading("Cards draft"); fireEvent.click(screen.getByRole("button", { name: "Save content" }));
    await screen.findByRole("status"); expect(screen.getByLabelText("Heading (English)")).toHaveValue("Cards draft"); expect(c.save).toHaveBeenCalledWith("cards", expect.anything());
  });
  it("keeps an unrelated section draft when an item is saved, hidden, then deleted", async () => {
    await mount(); editHeading("Unrelated hero draft"); await openItems();
    let card = screen.getByRole("heading", { name: "First card" }).closest("article")!;
    fireEvent.click(within(card).getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Title (English)"), { target: { value: "Item draft" } });
    fireEvent.click(within(card).getByRole("button", { name: "Hide" })); await screen.findByRole("status");
    expect(screen.getByLabelText("Title (English)")).toHaveValue("Item draft");
    fireEvent.click(screen.getByRole("button", { name: "Save item" })); await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Item content saved."));
    expect(vi.mocked(c.itemSave).mock.calls[0]![2]).not.toHaveProperty("is_published");
    card = screen.getByRole("heading", { name: "Item draft" }).closest("article")!;
    fireEvent.click(within(card).getByRole("button", { name: /Delete item/ })); await waitFor(() => expect(screen.queryByRole("heading", { name: "Item draft" })).not.toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: c.name === "Homepage" ? /Hero heading/ : /Unrelated hero draft/ })); expect(screen.getByLabelText("Heading (English)")).toHaveValue("Unrelated hero draft");
  });
  it("preserves item drafts when item order and media change", async () => {
    const data = sections(); data[1]!.items[0]!.image = "/item.jpg";
    vi.mocked(c.load).mockResolvedValueOnce({ sections: data }); await mount(); await openItems();
    const card = screen.getByRole("heading", { name: "First card" }).closest("article")!;
    fireEvent.click(within(card).getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Title (English)"), { target: { value: "Keep item draft" } });
    fireEvent.click(within(card).getByRole("button", { name: c.name === "Homepage" ? "Clear" : "Clear image" }));
    await screen.findByRole("status"); expect(screen.getByLabelText("Title (English)")).toHaveValue("Keep item draft");
    fireEvent.click(within(card).getByRole("button", { name: c.name === "Homepage" ? "Move down" : "Down" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Order saved."));
    expect(screen.getByLabelText("Title (English)")).toHaveValue("Keep item draft"); expect(c.itemSave).not.toHaveBeenCalled();
  });
  it("preserves a new-item draft while saving another item and uses unique field IDs", async () => {
    await mount(); await openItems();
    fireEvent.click(screen.getAllByRole("button", { name: c.name === "Homepage" ? "Add item" : "Add card" })[0]!);
    const newTitle = screen.getByLabelText("Title (English)");
    fireEvent.change(newTitle, { target: { value: "Unsubmitted new item" } });
    const card = screen.getByRole("heading", { name: "First card" }).closest("article")!;
    fireEvent.click(within(card).getByRole("button", { name: "Edit" }));
    const ids = Array.from(document.querySelectorAll("input[id], textarea[id]")).map(element => element.id);
    expect(new Set(ids).size).toBe(ids.length);
    fireEvent.click(within(card).getByRole("button", { name: "Save item" }));
    await screen.findByRole("status"); expect(newTitle).toHaveValue("Unsubmitted new item"); expect(c.create).not.toHaveBeenCalled();
  });
  it("keeps newer creation input when a submitted item is added", async () => {
    await mount(); await openItems();
    fireEvent.click(screen.getAllByRole("button", { name: c.name === "Homepage" ? "Add item" : "Add card" })[0]!);
    const title = screen.getByLabelText("Title (English)"); fireEvent.change(title, { target: { value: "Submitted item" } });
    const pending = deferred<Item>(); vi.mocked(c.create).mockReturnValueOnce(pending.promise);
    fireEvent.click(screen.getByRole("button", { name: c.name === "Homepage" ? "Save item" : "Create card" }));
    fireEvent.change(title, { target: { value: "Next item draft" } });
    await act(async () => pending.resolve({ ...item(99), title_en: "Submitted item" }));
    expect(title).toHaveValue("Next item draft"); expect(screen.getByRole("heading", { name: "Submitted item" })).toBeInTheDocument(); expect(c.load).toHaveBeenCalledTimes(1);
  });
  it("connects tab panels and applies arrow focus/selection", async () => {
    await mount(); const content = screen.getByRole("tab", { name: "Content" }); content.focus(); fireEvent.keyDown(content, { key: "End" });
    const settings = screen.getByRole("tab", { name: "Visibility & order" }); expect(settings).toHaveFocus(); expect(settings).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel")).toHaveAttribute("aria-labelledby", settings.id);
    fireEvent.keyDown(settings, { key: "Home" }); expect(content).toHaveFocus(); expect(screen.getByLabelText("Heading (English)")).toBeInTheDocument();
  });
  it("renders Bulgarian controls and distinguishes input languages", async () => {
    await mount("bg"); expect(screen.getByRole("button", { name: "Запазване на съдържанието" })).toBeInTheDocument();
    expect(screen.getByLabelText("Заглавие (български)")).toBeInTheDocument(); expect(screen.getByRole("group", { name: "Английски" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Hide section" })).not.toBeInTheDocument();
  });
});
