import React from "react";
import { screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider, useLocale } from "next-intl";
import { vi, describe, it, expect } from "vitest";
import { renderWithIntl } from "../../test-utils";
import bgMessages from "@/messages/bg.json";

vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, href, onClick, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => {
    const locale = useLocale();
    return <a href={'/' + locale + href} {...props} onClick={(event) => { event.preventDefault(); onClick?.(event); }}>{children}</a>;
  },
  usePathname: () => "/account",
}));
vi.mock("@/components/layout/LanguageToggle", () => ({ LanguageToggle: () => <button>EN</button> }));
vi.mock("@/contexts/CartContext", () => ({ useCart: () => ({ item_count: 0, openDrawer: vi.fn() }) }));
vi.mock("@/contexts/SavedProductsContext", () => ({ useSavedProducts: () => ({ savedCount: 1 }) }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: { id: "customer", name: "Marie", email: "marie@example.com", avatar_url: null, is_admin: false },
    isAuthenticated: true,
    isLoading: false,
    isLoggingOut: false,
    logoutError: null,
    logout: vi.fn().mockResolvedValue(true),
  }),
}));
import { Header } from "@/components/layout/Header";

describe("Header account navigation", () => {
  it.each([
    ["My Account", "/en/account"],
    ["My Orders", "/en/orders"],
    [/Saved Products/, "/en/account#saved-products"],
  ])("closes the enclosing drawer when selecting %s", async (name, href) => {
    const user = userEvent.setup();
    renderWithIntl(<Header />);
    const trigger = screen.getByRole("button", { name: "Open menu" });
    await user.click(trigger);
    const dialog = screen.getByRole("dialog", { name: "Menu" });
    expect(document.body.style.overflow).toBe("hidden");
    await user.click(within(dialog).getByRole("button", { name: "My Account" }));
    const link = within(dialog).getByRole("link", { name });
    expect(link).toHaveAttribute("href", href);
    await user.click(link);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(document.body.style.overflow).toBe("");
    expect(trigger).toHaveFocus();
  });

  it("closes only the nested account disclosure on the first Escape", async () => {
    const user = userEvent.setup();
    renderWithIntl(<Header />);
    await user.click(screen.getByRole("button", { name: "Open menu" }));
    const dialog = screen.getByRole("dialog", { name: "Menu" });
    const accountTrigger = within(dialog).getByRole("button", { name: "My Account" });
    await waitFor(() => expect(within(dialog).getByRole("button", { name: "Close menu" })).toHaveFocus());
    await user.click(accountTrigger);
    await user.tab();
    expect(within(dialog).getByRole("link", { name: "My Account" })).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(accountTrigger).toHaveFocus();
    expect(accountTrigger).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("dialog", { name: "Menu" })).toBeInTheDocument();
    expect(document.body.style.overflow).toBe("hidden");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe("");
  });

  it("preserves Bulgarian when selecting the saved-products anchor", async () => {
    const user = userEvent.setup();
    renderWithIntl(<NextIntlClientProvider locale="bg" messages={bgMessages}><Header /></NextIntlClientProvider>);
    await user.click(screen.getByRole("button", { name: bgMessages.header.openMenu }));
    const dialog = screen.getByRole("dialog", { name: bgMessages.header.mobileMenuTitle });
    await user.click(within(dialog).getByRole("button", { name: bgMessages.auth.myAccount }));
    const link = within(dialog).getByRole("link", { name: new RegExp(bgMessages.auth.savedProducts) });
    expect(link).toHaveAttribute("href", "/bg/account#saved-products");
    await user.click(link);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
