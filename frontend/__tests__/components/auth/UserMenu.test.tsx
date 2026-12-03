import React from "react";
import { fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi, describe, it, expect, beforeEach } from "vitest";
import { renderWithIntl } from "../../test-utils";

vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, href, onClick, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...props} onClick={(event) => { event.preventDefault(); onClick?.(event); }}>{children}</a>
  ),
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: vi.fn() }));
vi.mock("@/contexts/SavedProductsContext", () => ({ useSavedProducts: () => ({ savedCount: 1 }) }));

import { useAuth } from "@/contexts/AuthContext";
import { UserMenu } from "@/components/auth/UserMenu";

const mockLogout = vi.fn();
const authState = () => ({
  user: { id: "user-001", email: "marie@ateliermarie.com", name: "Marie", avatar_url: "https://example.com/avatar.jpg", is_admin: false },
  isAuthenticated: true,
  isLoading: false,
  isLoggingOut: false,
  logoutError: null as string | null,
  error: null,
  login: vi.fn(),
  logout: mockLogout,
  loginComplete: vi.fn(),
});
const mockedUseAuth = vi.mocked(useAuth);

describe("UserMenu", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockLogout.mockResolvedValue(true);
    mockedUseAuth.mockReturnValue(authState());
  });

  it("renders an avatar and falls back to an initial when its image fails", () => {
    renderWithIntl(<UserMenu />);
    const image = document.querySelector("img");
    expect(image?.getAttribute("src")).toContain(encodeURIComponent("https://example.com/avatar.jpg"));
    fireEvent.error(image as HTMLImageElement);
    expect(screen.getByText("M")).toBeInTheDocument();
    expect(document.querySelector("img")).not.toBeInTheDocument();
  });

  it("uses disclosure semantics and closes on a second trigger click", async () => {
    const user = userEvent.setup();
    renderWithIntl(<UserMenu />);
    const trigger = screen.getByRole("button", { name: "My Account" });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(trigger).not.toHaveAttribute("aria-haspopup");
    await user.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(document.getElementById(trigger.getAttribute("aria-controls")!)).toBeInTheDocument();
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    await user.click(trigger);
    expect(screen.queryByRole("link", { name: "My Account" })).not.toBeInTheDocument();
  });

  it.each([
    ["My Account", "/account"],
    ["My Orders", "/orders"],
    [/Saved Products/, "/account#saved-products"],
  ])("notifies the enclosing navigation when selecting %s", async (name, href) => {
    const user = userEvent.setup();
    const onNavigate = vi.fn();
    renderWithIntl(<UserMenu onNavigate={onNavigate} />);
    await user.click(screen.getByRole("button", { name: "My Account" }));
    const link = screen.getByRole("link", { name });
    expect(link).toHaveAttribute("href", href);
    await user.click(link);
    expect(onNavigate).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: "My Account" })).toHaveAttribute("aria-expanded", "false");
  });

  it("allows ordinary Tab navigation and returns focus on Escape", async () => {
    const user = userEvent.setup();
    renderWithIntl(<UserMenu />);
    const trigger = screen.getByRole("button", { name: "My Account" });
    await user.click(trigger);
    await user.tab();
    expect(screen.getByRole("link", { name: "My Account" })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("link", { name: "My Orders" })).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(trigger).toHaveFocus();
    expect(trigger).toHaveAttribute("aria-expanded", "false");
  });

  it("closes after confirmed logout", async () => {
    const user = userEvent.setup();
    renderWithIntl(<UserMenu />);
    await user.click(screen.getByRole("button", { name: "My Account" }));
    await user.click(screen.getByRole("button", { name: "Sign Out" }));
    expect(mockLogout).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: "My Account" })).toHaveAttribute("aria-expanded", "false");
  });

  it("keeps failed logout visible and allows retry", async () => {
    const user = userEvent.setup();
    mockLogout.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const { rerender } = renderWithIntl(<UserMenu />);
    await user.click(screen.getByRole("button", { name: "My Account" }));
    await user.click(screen.getByRole("button", { name: "Sign Out" }));
    mockedUseAuth.mockReturnValue({ ...authState(), logoutError: "Could not sign out. Please try again." });
    rerender(<UserMenu />);
    expect(screen.getByRole("alert")).toHaveTextContent("Could not sign out");
    expect(screen.getByRole("button", { name: "My Account" })).toHaveAttribute("aria-expanded", "true");
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(mockLogout).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("button", { name: "My Account" })).toHaveAttribute("aria-expanded", "false");
  });

  it("keeps pending logout open and prevents another request", async () => {
    const user = userEvent.setup();
    mockedUseAuth.mockReturnValue({ ...authState(), isLoggingOut: true });
    renderWithIntl(<UserMenu />);
    await user.click(screen.getByRole("button", { name: "My Account" }));
    const pending = screen.getByRole("button", { name: "Signing out…" });
    expect(pending).toBeDisabled();
    await user.click(pending);
    expect(mockLogout).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "My Account" })).toHaveAttribute("aria-expanded", "true");
  });

  it("closes on an outside click", async () => {
    const user = userEvent.setup();
    renderWithIntl(<><UserMenu /><button>Outside</button></>);
    await user.click(screen.getByRole("button", { name: "My Account" }));
    await user.click(screen.getByRole("button", { name: "Outside" }));
    expect(screen.getByRole("button", { name: "My Account" })).toHaveAttribute("aria-expanded", "false");
  });

  it("renders the email initial when the name and avatar are unavailable", () => {
    const state = authState();
    mockedUseAuth.mockReturnValue({ ...state, user: { ...state.user, name: "", avatar_url: null } });
    renderWithIntl(<UserMenu />);
    expect(screen.getByText("M")).toBeInTheDocument();
  });
});
