import React from "react";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "../../test-utils";

const auth = vi.hoisted(() => ({ isLoading: false }));

vi.mock("@/i18n/navigation", () => ({
  Link: ({
    children,
    href,
    onClick,
    ...props
  }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a
      href={href}
      onClick={(event) => {
        event.preventDefault();
        onClick?.(event);
      }}
      {...props}
    >
      {children}
    </a>
  ),
  usePathname: () => "/contact",
  useRouter: () => ({ replace: vi.fn() }),
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams("source=faq"),
}));

vi.mock("@/contexts/CartContext", () => ({
  useCart: () => ({ item_count: 0, openDrawer: vi.fn() }),
}));

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: null,
    isAuthenticated: false,
    isLoading: auth.isLoading,
  }),
}));

vi.mock("@/components/auth/LoginButton", () => ({
  LoginButton: () => <button>Sign In</button>,
}));

vi.mock("@/components/auth/UserMenu", () => ({
  UserMenu: () => <button>Account</button>,
}));

vi.mock("@/lib/api", () => ({
  updateLocalePreference: vi.fn().mockResolvedValue(undefined),
}));

import { Header } from "@/components/layout/Header";

async function openLanguageMenu() {
  const user = userEvent.setup();
  renderWithIntl(<Header />);
  const openButton = screen.getByRole("button", { name: "Open menu" });
  await user.click(openButton);
  const drawer = await screen.findByRole("dialog", { name: "Menu" });
  const closeButton = within(drawer).getByRole("button", { name: "Close menu" });
  await waitFor(() => expect(closeButton).toHaveFocus());
  const trigger = within(drawer).getByRole("button", { name: "Change language" });
  await user.click(trigger);
  return { user, drawer, trigger, openButton, closeButton };
}

describe("Header language menu integration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auth.isLoading = false;
  });

  it("closes only the language menu on the first Escape, then the drawer", async () => {
    const { user, drawer, trigger, openButton } = await openLanguageMenu();
    expect(within(drawer).getByRole("menuitem", { name: "Switch to Bulgarian" })).toHaveFocus();

    await user.keyboard("{Escape}");

    expect(within(drawer).queryByRole("menu")).not.toBeInTheDocument();
    expect(drawer).toBeVisible();
    expect(trigger).toHaveFocus();
    expect(document.body.style.overflow).toBe("hidden");

    await user.keyboard("{Escape}");

    expect(screen.queryByRole("dialog", { name: "Menu" })).not.toBeInTheDocument();
    expect(openButton).toHaveFocus();
    expect(document.body.style.overflow).toBe("");
  });

  it.each(["{Home}", "{End}"])(
    "tabs from %s to the following drawer control and retains the trap",
    async (key) => {
      const { user, drawer, trigger, closeButton } = await openLanguageMenu();
      await user.keyboard(key);
      // user-event captures the original target before keydown; it cannot tab
      // natively after that item unmounts and focus returns to the trigger.
      expect(fireEvent.keyDown(document.activeElement!, { key: "Tab" })).toBe(true);
      expect(trigger).toHaveFocus();
      await user.tab();

      expect(within(drawer).queryByRole("menu")).not.toBeInTheDocument();
      expect(within(drawer).getByRole("button", { name: "Sign In" })).toHaveFocus();
      await user.tab();
      expect(closeButton).toHaveFocus();
      expect(document.body.style.overflow).toBe("hidden");
    },
  );

  it("Shift+Tab closes the language menu and goes to the preceding drawer link", async () => {
    const { user, drawer, trigger } = await openLanguageMenu();
    await user.keyboard("{End}");
    expect(fireEvent.keyDown(document.activeElement!, { key: "Tab", shiftKey: true })).toBe(true);
    expect(trigger).toHaveFocus();
    await user.tab({ shift: true });

    expect(within(drawer).queryByRole("menu")).not.toBeInTheDocument();
    expect(within(drawer).getByRole("link", { name: "Contact" })).toHaveFocus();
    expect(document.body.style.overflow).toBe("hidden");
  });

  it.each(["{Home}", "{End}"])(
    "keeps Tab inside the drawer from %s when language is its last control",
    async (key) => {
      auth.isLoading = true;
      const { user, drawer, closeButton } = await openLanguageMenu();
      await user.keyboard(key);
      await user.tab();

      expect(within(drawer).queryByRole("menu")).not.toBeInTheDocument();
      expect(closeButton).toHaveFocus();
      expect(document.body.style.overflow).toBe("hidden");
    },
  );
});
