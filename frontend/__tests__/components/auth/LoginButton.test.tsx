import React from "react";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi, describe, it, expect, beforeEach } from "vitest";
import { renderWithIntl } from "../../test-utils";

const authState = vi.hoisted(() => ({ isLoading: false, isAuthenticated: false }));
const mockLogin = vi.fn();
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ ...authState, login: mockLogin }) }));
import { LoginButton } from "@/components/auth/LoginButton";

describe("LoginButton", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authState.isLoading = false;
    authState.isAuthenticated = false;
  });

  it("renders Sign In and starts login for a confirmed anonymous user", async () => {
    const user = userEvent.setup();
    renderWithIntl(<LoginButton />);
    await user.click(screen.getByRole("button", { name: "Sign In" }));
    expect(mockLogin).toHaveBeenCalledOnce();
  });

  it("hides Sign In while authentication hydrates", () => {
    authState.isLoading = true;
    renderWithIntl(<LoginButton />);
    expect(screen.queryByRole("button", { name: "Sign In" })).not.toBeInTheDocument();
  });

  it("hides Sign In for an authenticated user", () => {
    authState.isAuthenticated = true;
    renderWithIntl(<LoginButton />);
    expect(screen.queryByRole("button", { name: "Sign In" })).not.toBeInTheDocument();
  });
});
