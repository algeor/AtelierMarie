import { Component, type ReactNode } from "react";
import { render, screen, waitFor, act } from "@testing-library/react";
import { vi, describe, it, expect, beforeEach, afterEach } from "vitest";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import type { UserResponse } from "@/lib/types";

vi.mock("@/lib/api", () => ({
  getCurrentUser: vi.fn(),
  logout: vi.fn(),
}));

import { getCurrentUser, logout as apiLogout } from "@/lib/api";

const mockedGetCurrentUser = vi.mocked(getCurrentUser);
const mockedApiLogout = vi.mocked(apiLogout);

const mockUser: UserResponse = {
  id: "user-001",
  email: "marie@ateliermarie.com",
  name: "Marie",
  avatar_url: "https://example.com/avatar.jpg",
  is_admin: false,
};

let latestAuth: ReturnType<typeof useAuth>;
const originalLocation = window.location;

function setLocation(pathname: string, search = "", hash = "") {
  Object.defineProperty(window, "location", {
    value: { pathname, search, hash, href: "" },
    writable: true,
    configurable: true,
  });
}

function TestComponent() {
  const auth = useAuth();
  latestAuth = auth;
  return (
    <div>
      <div data-testid="user">{auth.user?.name ?? "null"}</div>
      <div data-testid="loading">{String(auth.isLoading)}</div>
      <div data-testid="authenticated">{String(auth.isAuthenticated)}</div>
      <div data-testid="error">{auth.error ?? ""}</div>
      <div data-testid="logout-error">{auth.logoutError ?? ""}</div>
      <div data-testid="logging-out">{String(auth.isLoggingOut)}</div>
      <button onClick={auth.login}>login</button>
      <button onClick={auth.logout}>logout</button>
      <button onClick={() => auth.loginComplete(mockUser)}>loginComplete</button>
    </div>
  );
}

function renderWithProvider() {
  return render(
    <AuthProvider>
      <TestComponent />
    </AuthProvider>
  );
}

class AuthErrorBoundary extends Component<
  { children: ReactNode },
  { message: string | null }
> {
  state = { message: null };

  static getDerivedStateFromError(error: Error) {
    return { message: error.message };
  }

  render() {
    if (this.state.message) {
      return <div data-testid="auth-error">{this.state.message}</div>;
    }
    return this.props.children;
  }
}

describe("AuthContext", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    sessionStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
    Object.defineProperty(window, "location", {
      value: originalLocation, writable: true, configurable: true,
    });
  });

  describe("hydration", () => {
    it("hydrates with authenticated user", async () => {
      mockedGetCurrentUser.mockResolvedValueOnce(mockUser);
      renderWithProvider();

      expect(screen.getByTestId("loading").textContent).toBe("true");

      await waitFor(() => {
        expect(screen.getByTestId("loading").textContent).toBe("false");
      });
      expect(screen.getByTestId("user").textContent).toBe("Marie");
      expect(screen.getByTestId("authenticated").textContent).toBe("true");
    });

    it("hydrates as anonymous when getCurrentUser returns null", async () => {
      mockedGetCurrentUser.mockResolvedValueOnce(null);
      renderWithProvider();

      await waitFor(() => {
        expect(screen.getByTestId("loading").textContent).toBe("false");
      });
      expect(screen.getByTestId("user").textContent).toBe("null");
      expect(screen.getByTestId("authenticated").textContent).toBe("false");
    });

    it("handles hydration network failure", async () => {
      mockedGetCurrentUser.mockRejectedValueOnce(new Error("Network error"));
      renderWithProvider();

      await waitFor(() => {
        expect(screen.getByTestId("loading").textContent).toBe("false");
      });
      expect(screen.getByTestId("user").textContent).toBe("null");
      expect(screen.getByTestId("error").textContent).toBe(
        "Failed to check authentication status."
      );
    });
  });

  describe("login", () => {
    it("navigates to backend auth login URL", async () => {
      mockedGetCurrentUser.mockResolvedValueOnce(null);

      // Mock window.location
      const originalLocation = window.location;
      Object.defineProperty(window, "location", {
        value: { pathname: "/products", search: "", hash: "", href: "" },
        writable: true,
        configurable: true,
      });

      renderWithProvider();
      await waitFor(() => {
        expect(screen.getByTestId("loading").textContent).toBe("false");
      });

      act(() => {
        screen.getByText("login").click();
      });

      expect(window.location.href).toContain("/v1/auth/login?redirect_to=");

      Object.defineProperty(window, "location", {
        value: originalLocation,
        writable: true,
        configurable: true,
      });
    });

    it("stores and sends query parameters and anchors", async () => {
      mockedGetCurrentUser.mockResolvedValueOnce(null);
      setLocation("/bg/products", "?category=candles&sort=price_asc", "#collection");
      renderWithProvider();
      await waitFor(() => expect(screen.getByTestId("loading")).toHaveTextContent("false"));
      act(() => latestAuth.login());
      const expected = "/bg/products?category=candles&sort=price_asc#collection";
      expect(sessionStorage.getItem("auth_redirect_to")).toBe(expected);
      expect(new URL(window.location.href).searchParams.get("redirect_to")).toBe(expected);
    });

    it.each(["oauth_cancelled", "oauth_error"])("retries %s without replacing the original destination", async (error) => {
      mockedGetCurrentUser.mockResolvedValueOnce(null);
      setLocation("/bg/auth/callback", "?error=" + error);
      sessionStorage.setItem("auth_redirect_to", "/bg/account#saved-products");
      renderWithProvider();
      await waitFor(() => expect(screen.getByTestId("loading")).toHaveTextContent("false"));
      act(() => latestAuth.login());
      act(() => latestAuth.login());
      expect(sessionStorage.getItem("auth_redirect_to")).toBe("/bg/account#saved-products");
      expect(new URL(window.location.href).searchParams.get("redirect_to")).toBe("/bg/account#saved-products");
    });
  });

  describe("logout", () => {
    it("clears user state on successful logout", async () => {
      mockedGetCurrentUser.mockResolvedValueOnce(mockUser);
      mockedApiLogout.mockResolvedValueOnce(undefined);

      renderWithProvider();
      await waitFor(() => {
        expect(screen.getByTestId("authenticated").textContent).toBe("true");
      });

      await act(async () => {
        screen.getByText("logout").click();
      });

      expect(screen.getByTestId("user").textContent).toBe("null");
      expect(screen.getByTestId("authenticated").textContent).toBe("false");
    });

    it("retains user state and exposes recovery when API call fails", async () => {
      mockedGetCurrentUser.mockResolvedValueOnce(mockUser);
      mockedApiLogout.mockRejectedValueOnce(new Error("Network error"));

      renderWithProvider();
      await waitFor(() => {
        expect(screen.getByTestId("authenticated").textContent).toBe("true");
      });

      await act(async () => {
        screen.getByText("logout").click();
      });

      expect(screen.getByTestId("user").textContent).toBe("Marie");
      expect(screen.getByTestId("authenticated").textContent).toBe("true");
      expect(screen.getByTestId("logout-error")).toHaveTextContent("Could not sign out. Please try again.");
      expect(screen.getByTestId("logging-out")).toHaveTextContent("false");
      mockedApiLogout.mockResolvedValueOnce(undefined);
      let success: boolean | undefined;
      await act(async () => { success = await latestAuth.logout(); });
      expect(success).toBe(true);
      expect(screen.getByTestId("authenticated")).toHaveTextContent("false");
      expect(screen.getByTestId("logout-error")).toHaveTextContent("");
    });

    it("deduplicates pending logout and does not clear the user during a rotation event", async () => {
      mockedGetCurrentUser.mockResolvedValueOnce(mockUser);
      let finishLogout!: () => void;
      mockedApiLogout.mockReturnValueOnce(new Promise<void>((resolve) => { finishLogout = resolve; }));
      renderWithProvider();
      await waitFor(() => expect(screen.getByTestId("authenticated")).toHaveTextContent("true"));
      let first!: Promise<boolean>;
      let second!: Promise<boolean>;
      act(() => {
        first = latestAuth.logout();
        second = latestAuth.logout();
        window.dispatchEvent(new Event("session-rotated"));
      });
      expect(first).toBe(second);
      expect(mockedApiLogout).toHaveBeenCalledTimes(1);
      expect(mockedGetCurrentUser).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId("logging-out")).toHaveTextContent("true");
      expect(screen.getByTestId("authenticated")).toHaveTextContent("true");
      await act(async () => { finishLogout(); await first; });
      expect(screen.getByTestId("logging-out")).toHaveTextContent("false");
      expect(screen.getByTestId("authenticated")).toHaveTextContent("false");
    });

    it("keeps logout failure visible beyond the generic error timer", async () => {
      vi.useFakeTimers();
      mockedGetCurrentUser.mockResolvedValueOnce(mockUser);
      mockedApiLogout.mockRejectedValueOnce(new Error("offline"));
      renderWithProvider();
      await act(async () => { await Promise.resolve(); });
      let success: boolean | undefined;
      await act(async () => { success = await latestAuth.logout(); });
      expect(success).toBe(false);
      await act(async () => { await vi.advanceTimersByTimeAsync(6000); });
      expect(screen.getByTestId("logout-error")).toHaveTextContent("Could not sign out. Please try again.");
      expect(screen.getByTestId("authenticated")).toHaveTextContent("true");
    });

    it("localizes logout failure in Bulgarian", async () => {
      setLocation("/bg/account");
      mockedGetCurrentUser.mockResolvedValueOnce(mockUser);
      mockedApiLogout.mockRejectedValueOnce(new Error("offline"));
      renderWithProvider();
      await waitFor(() => expect(screen.getByTestId("authenticated")).toHaveTextContent("true"));
      await act(async () => { await latestAuth.logout(); });
      expect(screen.getByTestId("logout-error")).toHaveTextContent("Неуспешен изход от профила. Моля, опитайте отново.");
    });
  });

  describe("loginComplete", () => {
    it("ignores an obsolete hydration result after login completes", async () => {
      let finishHydration!: (user: UserResponse | null) => void;
      mockedGetCurrentUser.mockReturnValueOnce(new Promise((resolve) => { finishHydration = resolve; }));
      renderWithProvider();
      act(() => latestAuth.loginComplete(mockUser));
      await act(async () => { finishHydration(null); });
      expect(screen.getByTestId("authenticated")).toHaveTextContent("true");
      expect(screen.getByTestId("loading")).toHaveTextContent("false");
    });

    it("updates state with user object", async () => {
      mockedGetCurrentUser.mockResolvedValueOnce(null);
      renderWithProvider();

      await waitFor(() => {
        expect(screen.getByTestId("loading").textContent).toBe("false");
      });

      act(() => {
        screen.getByText("loginComplete").click();
      });

      expect(screen.getByTestId("user").textContent).toBe("Marie");
      expect(screen.getByTestId("authenticated").textContent).toBe("true");
    });
  });

  describe("session-rotated event", () => {
    it("ignores a refresh started before confirmed logout", async () => {
      mockedGetCurrentUser.mockResolvedValueOnce(mockUser);
      let finishRefresh!: (user: UserResponse | null) => void;
      mockedGetCurrentUser.mockReturnValueOnce(new Promise((resolve) => { finishRefresh = resolve; }));
      mockedApiLogout.mockResolvedValueOnce(undefined);
      renderWithProvider();
      await waitFor(() => expect(screen.getByTestId("authenticated")).toHaveTextContent("true"));
      act(() => { window.dispatchEvent(new Event("session-rotated")); });
      await act(async () => { await latestAuth.logout(); });
      await act(async () => { finishRefresh(mockUser); });
      expect(screen.getByTestId("authenticated")).toHaveTextContent("false");
    });

    it("retains a confirmed user when session refresh fails", async () => {
      mockedGetCurrentUser.mockResolvedValueOnce(mockUser);
      mockedGetCurrentUser.mockRejectedValueOnce(new Error("offline"));
      renderWithProvider();
      await waitFor(() => expect(screen.getByTestId("authenticated")).toHaveTextContent("true"));
      await act(async () => { window.dispatchEvent(new Event("session-rotated")); });
      expect(screen.getByTestId("authenticated")).toHaveTextContent("true");
    });

    it("re-fetches user on session-rotated event", async () => {
      mockedGetCurrentUser.mockResolvedValueOnce(mockUser);
      renderWithProvider();

      await waitFor(() => {
        expect(screen.getByTestId("authenticated").textContent).toBe("true");
      });

      // Simulate session rotation — user logged out
      mockedGetCurrentUser.mockResolvedValueOnce(null);
      act(() => {
        window.dispatchEvent(new Event("session-rotated"));
      });

      await waitFor(() => {
        expect(screen.getByTestId("user").textContent).toBe("null");
      });
    });
  });

  describe("error auto-clear", () => {
    it("clears error after 5 seconds", async () => {
      vi.useFakeTimers();
      mockedGetCurrentUser.mockRejectedValueOnce(new Error("fail"));

      renderWithProvider();

      // Advance to let the promise microtask run
      await act(async () => {
        await vi.advanceTimersByTimeAsync(100);
      });

      expect(screen.getByTestId("error").textContent).toBe(
        "Failed to check authentication status."
      );

      act(() => {
        vi.advanceTimersByTime(5000);
      });

      expect(screen.getByTestId("error").textContent).toBe("");
      vi.useRealTimers();
    });
  });

  describe("isAuthenticated derivation", () => {
    it("is true when user is non-null", async () => {
      mockedGetCurrentUser.mockResolvedValueOnce(mockUser);
      renderWithProvider();

      await waitFor(() => {
        expect(screen.getByTestId("authenticated").textContent).toBe("true");
      });
    });

    it("is false when user is null", async () => {
      mockedGetCurrentUser.mockResolvedValueOnce(null);
      renderWithProvider();

      await waitFor(() => {
        expect(screen.getByTestId("authenticated").textContent).toBe("false");
      });
    });
  });

  describe("useAuth outside provider", () => {
    it("throws when used outside AuthProvider", () => {
      function Orphan() {
        useAuth();
        return null;
      }

      const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      const handleWindowError = (event: ErrorEvent) => event.preventDefault();
      window.addEventListener("error", handleWindowError);
      try {
        render(
          <AuthErrorBoundary>
            <Orphan />
          </AuthErrorBoundary>
        );
        expect(screen.getByTestId("auth-error")).toHaveTextContent(
          "useAuth must be used within an AuthProvider"
        );
      } finally {
        window.removeEventListener("error", handleWindowError);
        consoleSpy.mockRestore();
      }
    });
  });
});
