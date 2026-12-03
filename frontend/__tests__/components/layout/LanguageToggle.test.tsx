/**
 * Tests for LanguageToggle dropdown.
 *
 * Verifies:
 * - Trigger shows flag of the CURRENT locale (not the target)
 * - Dropdown closed by default; opens on trigger click
 * - Selecting a different locale navigates, sets the cookie, calls the backend
 * - Selecting the active locale is a no-op (menu just closes)
 * - Escape and click-outside close the menu
 * - 44px touch target and graceful backend failure preserved
 */
import { render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi, describe, it, expect, beforeEach } from "vitest";

const mockReplace = vi.fn();
const mockPathname = "/products";
let mockSearchParams = new URLSearchParams();

vi.mock("next-intl", () => ({
  useLocale: vi.fn(() => "en"),
  useTranslations: vi.fn(() => (key: string) => {
    const translations: Record<string, string> = {
      changeLanguage: "Change language",
      switchToBulgarian: "Превключи на български",
      switchToEnglish: "Switch to English",
    };
    return translations[key] ?? key;
  }),
}));

vi.mock("@/i18n/navigation", () => ({
  useRouter: () => ({ replace: mockReplace }),
  usePathname: () => mockPathname,
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => mockSearchParams,
}));

import { useLocale } from "next-intl";
import { LanguageToggle } from "@/components/layout/LanguageToggle";

const mockedUseLocale = vi.mocked(useLocale);

function openMenu() {
  fireEvent.click(screen.getByRole("button", { name: /change language/i }));
}

describe("LanguageToggle", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSearchParams = new URLSearchParams();
    // Reset cookie
    Object.defineProperty(document, "cookie", {
      writable: true,
      value: "",
    });
    // Mock fetch for locale preference update
    global.fetch = vi.fn().mockResolvedValue({ ok: true });
  });

  describe("trigger shows the CURRENT locale's flag", () => {
    it("shows the English flag (🇬🇧) and EN code when locale is en", () => {
      mockedUseLocale.mockReturnValue("en");
      render(<LanguageToggle />);
      const trigger = screen.getByRole("button", { name: /change language/i });
      expect(trigger).toHaveTextContent("🇬🇧");
      expect(trigger).toHaveTextContent("EN");
    });

    it("shows the Bulgarian flag (🇧🇬) and BG code when locale is bg", () => {
      mockedUseLocale.mockReturnValue("bg");
      render(<LanguageToggle />);
      const trigger = screen.getByRole("button", { name: /change language/i });
      expect(trigger).toHaveTextContent("🇧🇬");
      expect(trigger).toHaveTextContent("BG");
    });
  });

  describe("dropdown visibility", () => {
    it("is closed by default (aria-expanded=false, no menu in DOM)", () => {
      mockedUseLocale.mockReturnValue("en");
      render(<LanguageToggle />);
      const trigger = screen.getByRole("button", { name: /change language/i });
      expect(trigger).toHaveAttribute("aria-expanded", "false");
      expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    });

    it("opens when the trigger is clicked", () => {
      mockedUseLocale.mockReturnValue("en");
      render(<LanguageToggle />);
      openMenu();
      const trigger = screen.getByRole("button", { name: /change language/i });
      expect(trigger).toHaveAttribute("aria-expanded", "true");
      expect(screen.getByRole("menu")).toBeInTheDocument();
      expect(
        screen.getByRole("menuitem", { name: /switch to english/i })
      ).toBeInTheDocument();
      expect(
        screen.getByRole("menuitem", { name: /превключи на български/i })
      ).toBeInTheDocument();
    });

    it("marks the active locale with aria-current when open (en active)", () => {
      mockedUseLocale.mockReturnValue("en");
      render(<LanguageToggle />);
      openMenu();
      const enItem = screen.getByRole("menuitem", { name: /switch to english/i });
      const bgItem = screen.getByRole("menuitem", {
        name: /превключи на български/i,
      });
      expect(enItem).toHaveAttribute("aria-current", "true");
      expect(bgItem).not.toHaveAttribute("aria-current");
    });

    it("marks the active locale with aria-current when open (bg active)", () => {
      mockedUseLocale.mockReturnValue("bg");
      render(<LanguageToggle />);
      openMenu();
      const enItem = screen.getByRole("menuitem", { name: /switch to english/i });
      const bgItem = screen.getByRole("menuitem", {
        name: /превключи на български/i,
      });
      expect(bgItem).toHaveAttribute("aria-current", "true");
      expect(enItem).not.toHaveAttribute("aria-current");
    });
  });

  describe("selecting the other locale", () => {
    beforeEach(() => {
      mockedUseLocale.mockReturnValue("en");
    });

    it("navigates to the selected locale", () => {
      render(<LanguageToggle />);
      openMenu();
      fireEvent.click(
        screen.getByRole("menuitem", { name: /превключи на български/i })
      );
      expect(mockReplace).toHaveBeenCalledWith(mockPathname, { locale: "bg" });
    });

    it("preserves the current query string when switching locale", () => {
      mockSearchParams = new URLSearchParams("page=2&category=candles&token=abc123");
      render(<LanguageToggle />);
      openMenu();

      fireEvent.click(
        screen.getByRole("menuitem", { name: /превключи на български/i })
      );

      expect(mockReplace).toHaveBeenCalledWith(
        "/products?page=2&category=candles&token=abc123",
        { locale: "bg" }
      );
    });

    it("sets the NEXT_LOCALE cookie", () => {
      render(<LanguageToggle />);
      openMenu();
      fireEvent.click(
        screen.getByRole("menuitem", { name: /превключи на български/i })
      );
      expect(document.cookie).toContain("NEXT_LOCALE=bg");
    });

    it("sends locale preference update to the backend", () => {
      render(<LanguageToggle />);
      openMenu();
      fireEvent.click(
        screen.getByRole("menuitem", { name: /превключи на български/i })
      );
      expect(global.fetch).toHaveBeenCalledWith(
        "http://localhost:8000/v1/locale",
        expect.objectContaining({
          method: "PATCH",
          headers: expect.objectContaining({ "Content-Type": "application/json" }),
          body: JSON.stringify({ locale: "bg" }),
          credentials: "include",
        })
      );
    });

    it("closes the menu after selection", () => {
      render(<LanguageToggle />);
      openMenu();
      fireEvent.click(
        screen.getByRole("menuitem", { name: /превключи на български/i })
      );
      expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    });
  });

  describe("selecting the active locale", () => {
    it("does not navigate and does not touch cookie/backend", () => {
      mockedUseLocale.mockReturnValue("en");
      render(<LanguageToggle />);
      openMenu();
      fireEvent.click(
        screen.getByRole("menuitem", { name: /switch to english/i })
      );
      expect(mockReplace).not.toHaveBeenCalled();
      expect(document.cookie).not.toContain("NEXT_LOCALE=");
      expect(global.fetch).not.toHaveBeenCalled();
      expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    });
  });

  describe("dismissing the menu", () => {
    it("closes on Escape and returns focus to the trigger", async () => {
      const user = userEvent.setup();
      mockedUseLocale.mockReturnValue("en");
      render(<LanguageToggle />);
      openMenu();
      expect(screen.getByRole("menu")).toBeInTheDocument();

      await user.keyboard("{Escape}");

      expect(screen.queryByRole("menu")).not.toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: /change language/i })
      ).toHaveFocus();
    });

    it("closes on click outside", () => {
      mockedUseLocale.mockReturnValue("en");
      render(
        <div>
          <LanguageToggle />
          <button data-testid="outside">Outside</button>
        </div>
      );
      openMenu();
      expect(screen.getByRole("menu")).toBeInTheDocument();

      fireEvent.mouseDown(screen.getByTestId("outside"));

      expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    });
  });

  describe("keyboard navigation", () => {
    beforeEach(() => {
      mockedUseLocale.mockReturnValue("en");
    });

    it.each(["{Enter}", " ", "{ArrowDown}"])(
      "opens on %s and focuses the first language",
      async (key) => {
        const user = userEvent.setup();
        render(<LanguageToggle />);
        await user.tab();
        await user.keyboard(key);

        expect(
          screen.getByRole("menuitem", { name: /превключи на български/i }),
        ).toHaveFocus();
      },
    );

    it("opens on ArrowUp and focuses the last language", async () => {
      const user = userEvent.setup();
      render(<LanguageToggle />);
      await user.tab();
      await user.keyboard("{ArrowUp}");

      expect(screen.getByRole("menuitem", { name: /switch to english/i })).toHaveFocus();
    });

    it("focuses the first language on click and wraps arrow navigation", async () => {
      const user = userEvent.setup();
      render(<LanguageToggle />);
      await user.click(screen.getByRole("button", { name: /change language/i }));
      const first = screen.getByRole("menuitem", { name: /превключи на български/i });
      const last = screen.getByRole("menuitem", { name: /switch to english/i });

      expect(first).toHaveFocus();
      expect(first).toHaveAttribute("tabindex", "-1");
      expect(last).toHaveAttribute("tabindex", "-1");
      await user.keyboard("{ArrowUp}");
      expect(last).toHaveFocus();
      await user.keyboard("{ArrowDown}");
      expect(first).toHaveFocus();
      await user.keyboard("{ArrowDown}");
      expect(last).toHaveFocus();
      await user.keyboard("{ArrowDown}");
      expect(first).toHaveFocus();
      await user.keyboard("{End}");
      expect(last).toHaveFocus();
      await user.keyboard("{Home}");
      expect(first).toHaveFocus();
    });

    it.each([false, true])(
      "closes on Tab (shift=%s) and continues from the trigger",
      async (shift) => {
        const user = userEvent.setup();
        render(
          <>
            <button>Before</button>
            <LanguageToggle />
            <button>After</button>
          </>,
        );
        const trigger = screen.getByRole("button", { name: /change language/i });
        await user.click(trigger);
        await user.keyboard("{End}");
        // user-event retains the removed menu item as its Tab origin. Dispatch
        // keydown separately, then simulate native traversal from current focus.
        expect(fireEvent.keyDown(document.activeElement!, { key: "Tab", shiftKey: shift })).toBe(true);
        expect(trigger).toHaveFocus();
        await user.tab({ shift });

        expect(screen.queryByRole("menu")).not.toBeInTheDocument();
        expect(screen.getByRole("button", { name: shift ? "Before" : "After" })).toHaveFocus();
        expect(mockReplace).not.toHaveBeenCalled();
      },
    );

    it.each(["{Enter}", " "])(
      "selects a language on %s and preserves the query string",
      async (key) => {
        const user = userEvent.setup();
        mockSearchParams = new URLSearchParams("source=faq&page=2");
        render(<LanguageToggle />);
        const trigger = screen.getByRole("button", { name: /change language/i });
        await user.click(trigger);
        await user.keyboard(key);

        expect(mockReplace).toHaveBeenCalledExactlyOnceWith(
          "/products?source=faq&page=2",
          { locale: "bg" },
        );
        expect(document.cookie).toContain("NEXT_LOCALE=bg");
        expect(screen.queryByRole("menu")).not.toBeInTheDocument();
        expect(trigger).toHaveFocus();
      },
    );

    it("returns focus without navigating when the active locale is selected by keyboard", async () => {
      const user = userEvent.setup();
      render(<LanguageToggle />);
      const trigger = screen.getByRole("button", { name: /change language/i });
      await user.click(trigger);
      await user.keyboard("{End}{Enter}");

      expect(trigger).toHaveFocus();
      expect(screen.queryByRole("menu")).not.toBeInTheDocument();
      expect(mockReplace).not.toHaveBeenCalled();
      expect(global.fetch).not.toHaveBeenCalled();
      expect(document.cookie).toBe("");
    });

    it("preserves focus on an outside click target", async () => {
      const user = userEvent.setup();
      render(
        <>
          <LanguageToggle />
          <button>Outside</button>
        </>,
      );
      await user.click(screen.getByRole("button", { name: /change language/i }));
      await user.click(screen.getByRole("button", { name: "Outside" }));

      expect(screen.queryByRole("menu")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Outside" })).toHaveFocus();
    });

    it("closes when focus moves outside programmatically", () => {
      render(
        <>
          <LanguageToggle />
          <button>Outside</button>
        </>,
      );
      openMenu();
      fireEvent.blur(screen.getByRole("menuitem", { name: /превключи на български/i }), {
        relatedTarget: screen.getByRole("button", { name: "Outside" }),
      });

      expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    });

    it("gives multiple instances independent menu relationships", async () => {
      const user = userEvent.setup();
      render(
        <>
          <LanguageToggle />
          <LanguageToggle />
        </>,
      );
      const [first, second] = screen.getAllByRole("button", { name: /change language/i });
      expect(first!.id).not.toBe(second!.id);
      expect(first!.getAttribute("aria-controls")).not.toBe(second!.getAttribute("aria-controls"));

      await user.click(first!);
      expect(screen.getByRole("menu")).toHaveAttribute("id", first!.getAttribute("aria-controls"));
      expect(screen.getByRole("menu")).toHaveAttribute("aria-labelledby", first!.id);
      await user.click(second!);
      expect(screen.getByRole("menu")).toHaveAttribute("id", second!.getAttribute("aria-controls"));
      expect(screen.getByRole("menu")).toHaveAttribute("aria-labelledby", second!.id);
    });
  });

  it("does not crash if the backend locale update fails", () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockRejectedValue(
      new Error("Network error")
    );
    mockedUseLocale.mockReturnValue("en");
    render(<LanguageToggle />);
    openMenu();

    expect(() => {
      fireEvent.click(
        screen.getByRole("menuitem", { name: /превключи на български/i })
      );
    }).not.toThrow();
  });

  it("trigger has minimum touch target size (44px)", () => {
    mockedUseLocale.mockReturnValue("en");
    render(<LanguageToggle />);
    const trigger = screen.getByRole("button", { name: /change language/i });
    expect(trigger.className).toContain("min-w-[44px]");
    expect(trigger.className).toContain("min-h-[44px]");
  });
});
