import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "../../test-utils";
import type { FaqAdminResponse, FaqItemAdminResponse, FaqSectionAdminResponse } from "@/lib/types";

vi.mock("@/lib/api", () => ({
  getAdminFaq: vi.fn(),
  createFaqItem: vi.fn(),
  updateFaqItem: vi.fn(),
  deleteFaqItem: vi.fn(),
  reorderFaqItems: vi.fn(),
  updateFaqSection: vi.fn(),
}));

import { getAdminFaq, updateFaqItem, updateFaqSection, reorderFaqItems } from "@/lib/api";
import { FaqManager } from "@/components/admin/FaqManager";

const ITEM: FaqItemAdminResponse = {
  id: 10,
  section: "care",
  question_en: "Old EN question",
  question_bg: "Old BG question",
  answer_en: "Old EN answer",
  answer_bg: "Old BG answer",
  sort_order: 0,
  is_published: true,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

const FAQ: FaqAdminResponse = {
  sections: [
    {
      slug: "care",
      title_en: "Candle Care & Safety",
      title_bg: "Грижа и безопасност",
      icon: "✨",
      sort_order: 0,
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
      items: [ITEM],
    },
  ],
};

const mockedGetAdminFaq = vi.mocked(getAdminFaq);
const mockedUpdateFaqItem = vi.mocked(updateFaqItem);

describe("FaqManager", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedGetAdminFaq.mockResolvedValue(FAQ);
    mockedUpdateFaqItem.mockResolvedValue(ITEM);
  });

  it("requires English question before saving", async () => {
    renderWithIntl(<FaqManager />);
    await screen.findByText("Old EN question");

    const itemCard = screen.getByText("Old EN question").closest("article");
    expect(itemCard).not.toBeNull();
    fireEvent.click(within(itemCard!).getByRole("button", { name: "Edit" }));

    fireEvent.change(screen.getAllByLabelText("Question (EN)")[0]!, {
      target: { value: "" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save item" }));

    expect(await screen.findByText("English question is required.")).toBeInTheDocument();
    expect(mockedUpdateFaqItem).not.toHaveBeenCalled();
  });

  it("saves both-language item fields through the admin API", async () => {
    mockedUpdateFaqItem.mockResolvedValue({
      ...ITEM,
      question_en: "New EN question",
      question_bg: "New BG question",
      answer_en: "New EN answer",
      answer_bg: "New BG answer",
    });
    renderWithIntl(<FaqManager />);
    await screen.findByText("Old EN question");

    const itemCard = screen.getByText("Old EN question").closest("article");
    expect(itemCard).not.toBeNull();
    fireEvent.click(within(itemCard!).getByRole("button", { name: "Edit" }));

    fireEvent.change(screen.getAllByLabelText("Question (EN)")[0]!, {
      target: { value: "New EN question" },
    });
    fireEvent.change(screen.getAllByLabelText("Question (BG)")[0]!, {
      target: { value: "New BG question" },
    });
    fireEvent.change(screen.getAllByLabelText("Answer (EN)")[0]!, {
      target: { value: "New EN answer" },
    });
    fireEvent.change(screen.getAllByLabelText("Answer (BG)")[0]!, {
      target: { value: "New BG answer" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save item" }));

    await waitFor(() => {
      expect(mockedUpdateFaqItem).toHaveBeenCalledWith(
        10,
        expect.objectContaining({
          question_en: "New EN question",
          question_bg: "New BG question",
          answer_en: "New EN answer",
          answer_bg: "New BG answer",
        })
      );
    });
  });
  async function openQuestion() {
    renderWithIntl(<FaqManager />); await screen.findByText("Old EN question");
    fireEvent.click(within(screen.getByText("Old EN question").closest("article")!).getByRole("button", { name: "Edit" }));
  }

  it("preserves question text when hiding and limits the mutation to visibility", async () => {
    await openQuestion(); fireEvent.change(screen.getByLabelText("Question (EN)"), { target: { value: "Unsaved FAQ question" } });
    mockedUpdateFaqItem.mockResolvedValueOnce({ ...ITEM, is_published: false });
    fireEvent.click(screen.getByRole("button", { name: "Hide" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Item hidden.");
    expect(screen.getByLabelText("Question (EN)")).toHaveValue("Unsaved FAQ question");
    expect(mockedUpdateFaqItem).toHaveBeenCalledWith(10, { is_published: false });
  });

  it("preserves newer input and blocks concurrent save actions", async () => {
    await openQuestion(); let resolve!: (item: FaqItemAdminResponse) => void;
    mockedUpdateFaqItem.mockReturnValueOnce(new Promise(done => { resolve = done; }));
    fireEvent.change(screen.getByLabelText("Question (EN)"), { target: { value: "Submitted question" } });
    fireEvent.click(screen.getByRole("button", { name: "Save item" }));
    expect(screen.getByRole("button", { name: "Hide" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Question (EN)"), { target: { value: "Newer question" } });
    await act(async () => resolve({ ...ITEM, question_en: "Submitted question" }));
    expect(screen.getByLabelText("Question (EN)")).toHaveValue("Newer question");
    expect(mockedUpdateFaqItem).toHaveBeenCalledTimes(1);
    expect(mockedUpdateFaqItem.mock.calls[0]![1]).not.toHaveProperty("is_published");
    expect(mockedUpdateFaqItem.mock.calls[0]![1]).not.toHaveProperty("sort_order");
  });

  it("preserves drafts across item reorder", async () => {
    mockedGetAdminFaq.mockResolvedValueOnce({ sections: [{ ...FAQ.sections[0]!, items: [ITEM, { ...ITEM, id: 11, question_en: "Second question", sort_order: 1 }] }] });
    vi.mocked(reorderFaqItems).mockResolvedValueOnce({ sections: [{ ...FAQ.sections[0]!, items: [{ ...ITEM, sort_order: 1 }, { ...ITEM, id: 11, question_en: "Second question", sort_order: 0 }] }] });
    await openQuestion(); fireEvent.change(screen.getByLabelText("Question (EN)"), { target: { value: "Keep through reorder" } });
    const card = screen.getByLabelText("Question (EN)").closest("article")!;
    fireEvent.click(within(card).getByRole("button", { name: "Move down" }));
    await screen.findByRole("status"); expect(screen.getByLabelText("Question (EN)")).toHaveValue("Keep through reorder");
  });

  it("waits for all reorder requests and reports partial failure without discarding settings", async () => {
    const second: FaqSectionAdminResponse = { ...FAQ.sections[0]!, slug: "shipping", title_en: "Shipping", sort_order: 1, items: [] };
    mockedGetAdminFaq.mockResolvedValueOnce({ sections: [...FAQ.sections, second] });
    let resolve!: (section: typeof second) => void;
    vi.mocked(updateFaqSection).mockImplementation((slug, data) => slug === "shipping" ? Promise.reject(new Error("failure")) : new Promise(done => { resolve = done; }));
    renderWithIntl(<FaqManager />); await screen.findByText("Old EN question");
    fireEvent.click(screen.getByRole("tab", { name: "Section settings" }));
    fireEvent.change(screen.getByLabelText("Title (EN)"), { target: { value: "Unsaved section title" } });
    const navCard = screen.getByRole("heading", { name: "Unsaved section title", level: 3 }).closest("article")!;
    fireEvent.click(within(navCard).getByRole("button", { name: "Move down" }));
    expect(screen.getByRole("button", { name: "Save section" })).toBeDisabled();
    await act(async () => { await Promise.resolve(); });
    expect(screen.getByRole("button", { name: "Save section" })).toBeDisabled();
    await act(async () => resolve({ ...FAQ.sections[0]!, sort_order: 1 }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Some order changes failed");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Title (EN)")).toHaveValue("Unsaved section title");
  });

  it("clears a previous success on save failure and retains the draft", async () => {
    await openQuestion(); fireEvent.click(screen.getByRole("button", { name: "Save item" })); await screen.findByRole("status");
    fireEvent.change(screen.getByLabelText("Question (EN)"), { target: { value: "Retry me" } });
    mockedUpdateFaqItem.mockRejectedValueOnce(new Error("failure")); fireEvent.click(screen.getByRole("button", { name: "Save item" }));
    await screen.findByRole("alert"); expect(screen.queryByRole("status")).not.toBeInTheDocument(); expect(screen.getByLabelText("Question (EN)")).toHaveValue("Retry me");
  });

  it("supports arrow activation and Bulgarian workspace labels", async () => {
    renderWithIntl(<FaqManager />, { locale: "bg" }); await screen.findByText("Old EN question");
    const questions = screen.getByRole("tab", { name: "Въпроси" }); questions.focus(); fireEvent.keyDown(questions, { key: "ArrowRight" });
    const settings = screen.getByRole("tab", { name: "Настройки на секцията" }); expect(settings).toHaveFocus(); expect(settings).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel")).toHaveAttribute("aria-labelledby", settings.id);
    expect(screen.queryByText("Question workspace")).not.toBeInTheDocument();
  });

});
