import React from "react";
import { act, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "../../test-utils";
import { TermsManager } from "@/components/admin/TermsManager";
import { PrivacyManager } from "@/components/admin/PrivacyManager";
import { CookiesManager } from "@/components/admin/CookiesManager";
import { SeoPagesManager } from "@/components/admin/SeoPagesManager";
import AdminLegalPage from "@/app/[locale]/admin/legal/page";
import * as fixtures from "@/lib/mock-api";

const { api, query } = vi.hoisted(() => ({
  query: { value: "" },
  api: {
    getAdminTerms: vi.fn(), updateTermsPage: vi.fn(), updateTermsSection: vi.fn(),
    getAdminPrivacy: vi.fn(), updatePrivacyPage: vi.fn(), updatePrivacySection: vi.fn(),
    getAdminCookies: vi.fn(), updateCookiesPage: vi.fn(), updateCookieSection: vi.fn(),
    getAdminSeoLandingPages: vi.fn(), updateSeoLandingPage: vi.fn(), updateSeoLandingFaqItem: vi.fn(),
    getAccountingConfig: vi.fn(), createSellerLegalProfile: vi.fn(),
  },
}));
vi.mock("@/lib/api", () => api);
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(query.value) }));
vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, ...props }: React.ComponentProps<"a">) => <a {...props}>{children}</a>,
}));

let terms: Awaited<ReturnType<typeof fixtures.getAdminTerms>>;
let privacy: Awaited<ReturnType<typeof fixtures.getAdminPrivacy>>;
let cookies: Awaited<ReturnType<typeof fixtures.getAdminCookies>>;
let seo: Awaited<ReturnType<typeof fixtures.getAdminSeoLandingPages>>;

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

beforeAll(async () => {
  [terms, privacy, cookies, seo] = await Promise.all([
    fixtures.getAdminTerms(), fixtures.getAdminPrivacy(), fixtures.getAdminCookies(), fixtures.getAdminSeoLandingPages(),
  ]);
});
beforeEach(() => {
  vi.resetAllMocks();
  query.value = "";
  api.getAdminTerms.mockResolvedValue(structuredClone(terms));
  api.getAdminPrivacy.mockResolvedValue(structuredClone(privacy));
  api.getAdminCookies.mockResolvedValue(structuredClone(cookies));
  api.getAdminSeoLandingPages.mockResolvedValue(structuredClone(seo));
  api.getAccountingConfig.mockResolvedValue({ seller_profile: null });
});

afterEach(() => vi.restoreAllMocks());

const policies = [
  { name: "Terms", Component: TermsManager, fixture: () => terms, load: api.getAdminTerms, savePage: api.updateTermsPage, saveSection: api.updateTermsSection },
  { name: "Privacy", Component: PrivacyManager, fixture: () => privacy, load: api.getAdminPrivacy, savePage: api.updatePrivacyPage, saveSection: api.updatePrivacySection },
  { name: "Cookies", Component: CookiesManager, fixture: () => cookies, load: api.getAdminCookies, savePage: api.updateCookiesPage, saveSection: api.updateCookieSection },
];

for (const { name, Component, fixture, load, savePage, saveSection } of policies) {
  describe(name + " draft protection", () => {
    it("retains newer page text and section drafts while allowing only one save", async () => {
      const result = deferred<ReturnType<typeof fixture>["page"]>();
      savePage.mockReturnValue(result.promise);
      renderWithIntl(<Component />);
      const meta = await screen.findByRole("textbox", { name: "Meta title (English)" });
      fireEvent.change(meta, { target: { value: "Submitted title" } });
      fireEvent.click(screen.getByRole("button", { name: "Save page" }));
      fireEvent.click(screen.getByRole("button", { name: "Save page" }));
      expect(savePage).toHaveBeenCalledTimes(1);
      fireEvent.change(meta, { target: { value: "Newer unsaved title" } });
      const section = fixture().sections[0]!;
      fireEvent.click(screen.getByRole("button", { name: (value) => value.startsWith(section.title_en) }));
      fireEvent.change(screen.getByRole("textbox", { name: "Body (English)" }), { target: { value: "Unrelated section draft" } });
      expect(screen.getByRole("button", { name: "Save section" })).toBeDisabled();
      fireEvent.click(screen.getByRole("button", { name: "Save section" }));
      expect(saveSection).not.toHaveBeenCalled();
      await act(async () => result.resolve({ ...fixture().page, meta_title_en: "Submitted title" }));
      expect(screen.getByRole("textbox", { name: "Body (English)" })).toHaveValue("Unrelated section draft");
      fireEvent.click(screen.getByRole("button", { name: (value) => value.startsWith("Page copy") }));
      expect(screen.getByRole("textbox", { name: "Meta title (English)" })).toHaveValue("Newer unsaved title");
      expect(screen.getByRole("status")).toHaveTextContent("Submitted page changes saved.");
      expect(savePage).toHaveBeenCalledWith(expect.objectContaining({ meta_title_en: "Submitted title" }));
    });

    it("preserves newer paragraph text after a normalized section response", async () => {
      const section = fixture().sections[0]!;
      const result = deferred<typeof section>();
      saveSection.mockReturnValue(result.promise);
      renderWithIntl(<Component />);
      await screen.findByRole("textbox", { name: "Meta title (English)" });
      fireEvent.click(screen.getByRole("button", { name: (value) => value.startsWith(section.title_en) }));
      fireEvent.change(screen.getByRole("textbox", { name: "Body (English)" }), { target: { value: " First paragraph\n\nSecond paragraph " } });
      if (name === "Terms") fireEvent.change(screen.getByRole("textbox", { name: "Form lines (English)" }), { target: { value: " Submitted form line " } });
      fireEvent.click(screen.getByRole("button", { name: "Save section" }));
      if (name === "Terms") fireEvent.change(screen.getByRole("textbox", { name: "Form lines (English)" }), { target: { value: "Newer form line\n" } });
      fireEvent.change(screen.getByRole("textbox", { name: "Body (English)" }), { target: { value: "Newer paragraph draft\n\n" } });
      fireEvent.change(screen.getByRole("textbox", { name: "Section title (English)" }), { target: { value: "Newer heading" } });
      await act(async () => result.resolve({ ...section, body_en: ["First paragraph", "Second paragraph"] }));
      expect(screen.getByRole("textbox", { name: "Body (English)" })).toHaveValue("Newer paragraph draft\n\n");
      expect(screen.getByRole("textbox", { name: "Section title (English)" })).toHaveValue("Newer heading");
      if (name === "Terms") expect(screen.getByRole("textbox", { name: "Form lines (English)" })).toHaveValue("Newer form line\n");
      expect(saveSection).toHaveBeenCalledWith(section.slug, expect.objectContaining({ body_en: ["First paragraph", "Second paragraph"] }));
    });

    it("clears prior success on failure, retains draft, and permits retry", async () => {
      savePage.mockResolvedValueOnce(fixture().page).mockRejectedValueOnce(new Error("failure")).mockResolvedValueOnce(fixture().page);
      renderWithIntl(<Component />);
      const meta = await screen.findByRole("textbox", { name: "Meta title (English)" });
      fireEvent.click(screen.getByRole("button", { name: "Save page" }));
      await screen.findByRole("status");
      fireEvent.change(meta, { target: { value: "Retry me" } });
      fireEvent.click(screen.getByRole("button", { name: "Save page" }));
      await screen.findByRole("alert");
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
      expect(meta).toHaveValue("Retry me");
      expect(screen.getByRole("button", { name: "Save page" })).toBeEnabled();
      fireEvent.click(screen.getByRole("button", { name: "Save page" }));
      await screen.findByRole("status");
      expect(savePage).toHaveBeenCalledTimes(3);
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("does not reset the selected target to the initial query after saving", async () => {
      const section = fixture().sections[0]!;
      query.value = "target=page";
      saveSection.mockResolvedValue(section);
      renderWithIntl(<Component />);
      await screen.findByRole("textbox", { name: "Meta title (English)" });
      fireEvent.click(screen.getByRole("button", { name: (value) => value.startsWith(section.title_en) }));
      fireEvent.click(screen.getByRole("button", { name: "Save section" }));
      await screen.findByRole("status");
      expect(screen.getByRole("textbox", { name: "Body (English)" })).toBeInTheDocument();
      expect(screen.queryByRole("textbox", { name: "Meta title (English)" })).not.toBeInTheDocument();
    });

    it("localizes every missing-translation caption in the Bulgarian gap dialog", async () => {
      const missing = structuredClone(fixture());
      for (const part of [missing.page, ...missing.sections]) {
        Object.assign(part, Object.fromEntries(Object.keys(part).filter((key) => key.endsWith("_bg")).map((key) => [key, null])));
      }
      load.mockResolvedValue(missing);
      const errors = vi.spyOn(console, "error").mockImplementation(() => {});
      renderWithIntl(<Component />, { locale: "bg" });
      const gaps = await screen.findAllByRole("button", { name: /липсващ/ });
      fireEvent.click(gaps[0]!);
      const dialog = screen.getByRole("dialog");
      expect(dialog).toHaveTextContent("Страница > Мета заглавие (Български)");
      expect(dialog).not.toHaveTextContent("Title BG");
      expect(dialog).not.toHaveTextContent("Page >");
      expect(errors).not.toHaveBeenCalled();
      errors.mockRestore();
    });

    it("localizes Bulgarian chrome and names both language groups", async () => {
      const errors = vi.spyOn(console, "error").mockImplementation(() => {});
      renderWithIntl(<Component />, { locale: "bg" });
      const english = await screen.findByRole("group", { name: "Английски" });
      expect(within(english).getAllByRole("textbox", { name: /\(Английски\)$/ }).length).toBeGreaterThan(0);
      expect(screen.getByRole("group", { name: "Български" })).toBeInTheDocument();
      expect(screen.getByText("Редактор на правни текстове")).toBeInTheDocument();
      expect(screen.queryByText("Legal copy workspace")).not.toBeInTheDocument();
      expect(errors).not.toHaveBeenCalled();
      errors.mockRestore();
    });
  });
}

describe("SEO content", () => {
  it("preserves new page, benefits and FAQ drafts after save, guarding all save buttons", async () => {
    const page = seo.pages[0]!;
    const result = deferred<typeof page>();
    api.updateSeoLandingPage.mockReturnValue(result.promise);
    renderWithIntl(<SeoPagesManager />);
    const meta = await screen.findByRole("textbox", { name: "Meta title (English)" });
    const benefits = screen.getByRole("textbox", { name: "Benefits (English), one per line" });
    fireEvent.change(meta, { target: { value: "Submitted metadata" } });
    fireEvent.change(benefits, { target: { value: " Benefit one \nBenefit two " } });
    fireEvent.click(screen.getByRole("button", { name: "Save page" }));
    fireEvent.change(meta, { target: { value: "Newer metadata" } });
    fireEvent.change(benefits, { target: { value: "Newer benefit\n" } });
    const question = screen.getAllByRole("textbox", { name: "Question (English)" })[0]!;
    fireEvent.change(question, { target: { value: "Unrelated FAQ draft" } });
    expect(screen.getAllByRole("button", { name: "Save question" }).every((button) => (button as HTMLButtonElement).disabled)).toBe(true);
    await act(async () => result.resolve({ ...page, meta_title_en: "Submitted metadata", benefits_en: ["Benefit one", "Benefit two"] }));
    expect(meta).toHaveValue("Newer metadata");
    expect(benefits).toHaveValue("Newer benefit\n");
    expect(question).toHaveValue("Unrelated FAQ draft");
    expect(api.updateSeoLandingPage).toHaveBeenCalledWith(page.slug, expect.objectContaining({ benefits_en: ["Benefit one", "Benefit two"] }));
  });

  it("retains typing during FAQ save and clears its success before an error", async () => {
    const page = seo.pages[0]!;
    const item = page.faq[0]!;
    const result = deferred<typeof item>();
    api.updateSeoLandingFaqItem.mockReturnValueOnce(result.promise).mockRejectedValueOnce(new Error("failure"));
    renderWithIntl(<SeoPagesManager />);
    const question = (await screen.findAllByRole("textbox", { name: "Question (English)" }))[0]!;
    fireEvent.change(question, { target: { value: "Submitted question" } });
    fireEvent.click(screen.getAllByRole("button", { name: "Save question" })[0]!);
    fireEvent.change(question, { target: { value: "Newer question" } });
    await act(async () => result.resolve({ ...item, question_en: "Submitted question" }));
    expect(question).toHaveValue("Newer question");
    expect(screen.getByRole("status")).toHaveTextContent("question");
    fireEvent.click(screen.getAllByRole("button", { name: "Save question" })[0]!);
    await screen.findByRole("alert");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(question).toHaveValue("Newer question");
  });

  it("shows a localized load failure instead of an endless loading state", async () => {
    api.getAdminSeoLandingPages.mockRejectedValue(new Error("failure"));
    renderWithIntl(<SeoPagesManager />, { locale: "bg" });
    expect(await screen.findByRole("alert")).toHaveTextContent("SEO страниците не могат да бъдат заредени.");
  });

  it("renders Bulgarian labels while preserving saved English public copy", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    renderWithIntl(<SeoPagesManager />, { locale: "bg" });
    expect(await screen.findByRole("textbox", { name: "Мета заглавие (английски)" })).toHaveValue(seo.pages[0]!.meta_title_en);
    expect(screen.getByRole("button", { name: "Запази страницата" })).toBeInTheDocument();
    expect(screen.queryByText("Page copy")).not.toBeInTheDocument();
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
  });
});

describe("Legal identity", () => {
  it("retains newly typed details during saving, prevents duplicates, and clears stale success on failure", async () => {
    const result = deferred<object>();
    api.createSellerLegalProfile.mockReturnValueOnce(result.promise).mockRejectedValueOnce(new Error("failure"));
    renderWithIntl(<AdminLegalPage />);
    const legalName = await screen.findByRole("textbox", { name: "Legal name" });
    fireEvent.change(legalName, { target: { value: "Submitted business" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    fireEvent.change(legalName, { target: { value: "Newer business" } });
    expect(api.createSellerLegalProfile).toHaveBeenCalledTimes(1);
    await act(async () => result.resolve({}));
    expect(legalName).toHaveValue("Newer business");
    expect(screen.getByRole("status")).toHaveTextContent("Submitted legal identity saved.");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByRole("alert");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(legalName).toHaveValue("Newer business");
    expect(api.createSellerLegalProfile.mock.calls[0]![0]).toMatchObject({ legal_name: "Submitted business" });
  });

  it("renders Bulgarian labels and scoped save feedback", async () => {
    api.createSellerLegalProfile.mockResolvedValue({});
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    renderWithIntl(<AdminLegalPage />, { locale: "bg" });
    const save = await screen.findByRole("button", { name: "Запази" });
    fireEvent.click(save);
    expect(await screen.findByRole("status")).toHaveTextContent("Изпратените данни за юридическото лице са запазени.");
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
  });
});
