import React from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { UserMenu } from "@/components/auth/UserMenu";
import { LoginButton } from "@/components/auth/LoginButton";
import { getCurrentUser, logout } from "@/lib/api";
import en from "@/messages/en.json";

vi.mock("@/lib/api", () => ({ getCurrentUser: vi.fn(), logout: vi.fn() }));
vi.mock("@/contexts/SavedProductsContext", () => ({ useSavedProducts: () => ({ savedCount: 1 }) }));
vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => <a {...props}>{children}</a>,
}));

const getUser = vi.mocked(getCurrentUser);
const apiLogout = vi.mocked(logout);
function Controls() {
  const auth = useAuth();
  return <>
    <p data-testid="auth-state">{auth.isAuthenticated ? auth.user?.email : "anonymous"}</p>
    {auth.isAuthenticated ? <UserMenu /> : <LoginButton />}
    <button type="button">Outside</button>
  </>;
}

describe("account logout recovery integration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getUser.mockReset();
    apiLogout.mockReset();
    getUser.mockResolvedValue({ id: "customer", name: "Marie", email: "marie@example.com", avatar_url: null, is_admin: false });
    apiLogout.mockResolvedValue(undefined);
  });

  it.each(["outside click", "Escape"])("retains failed logout recovery after pending disclosure dismissal by %s", async (dismissal) => {
    let rejectLogout!: (reason: unknown) => void;
    apiLogout.mockReturnValueOnce(new Promise<void>((_resolve, reject) => { rejectLogout = reject; }));
    const user = userEvent.setup();
    render(<NextIntlClientProvider locale="en" messages={en}><AuthProvider><Controls /></AuthProvider></NextIntlClientProvider>);
    const trigger = await screen.findByRole("button", { name: "My Account" });
    await user.click(trigger);
    await user.click(screen.getByRole("button", { name: "Sign Out" }));
    expect(screen.getByRole("button", { name: "Signing out…" })).toBeDisabled();
    expect(screen.getByTestId("auth-state")).toHaveTextContent("marie@example.com");
    if (dismissal === "outside click") await user.click(screen.getByRole("button", { name: "Outside" }));
    else { trigger.focus(); await user.keyboard("{Escape}"); }
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    await act(async () => { rejectLogout(new Error("offline")); });
    expect(screen.getByTestId("auth-state")).toHaveTextContent("marie@example.com");
    expect(screen.queryByRole("button", { name: "Sign In" })).not.toBeInTheDocument();
    await user.click(trigger);
    expect(screen.getByRole("alert")).toHaveTextContent(en.auth.logoutFailed);
    await user.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(screen.getByTestId("auth-state")).toHaveTextContent("anonymous"));
    expect(screen.getByRole("button", { name: "Sign In" })).toBeInTheDocument();
    expect(apiLogout).toHaveBeenCalledTimes(2);
  });
});
