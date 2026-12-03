import React from "react";
import { render, screen } from "@testing-library/react";
import { NextIntlClientProvider, useLocale } from "next-intl";
import userEvent from "@testing-library/user-event";
import { vi, describe, it, expect, beforeEach } from "vitest";
import { renderWithIntl } from "../test-utils";
import bgMessages from "@/messages/bg.json";
import enMessages from "@/messages/en.json";
import type { ProductResponse } from "@/lib/types";

const mockLogin = vi.fn();

vi.mock("next/link", () => ({
  default: ({
    children,
    href,
  }: {
    children: React.ReactNode;
    href: string;
  }) => <a href={href}>{children}</a>,
}));

vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, href }: { children: React.ReactNode; href: string }) => {
    const locale = useLocale();
    return <a href={`/${locale}${href}`}>{children}</a>;
  },
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/",
}));

vi.mock("@/components/products/ProductCard", () => ({
  ProductCard: ({ product }: { product: ProductResponse }) => <div>
    <a href={`/products/${product.id}`}>{product.name}</a>
    <button type="button">Remove {product.name}</button>
  </div>,
}));

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: vi.fn(),
}));

vi.mock("@/contexts/SavedProductsContext", () => ({
  useSavedProducts: vi.fn(),
  useOptionalSavedProducts: vi.fn(),
}));

import { useAuth } from "@/contexts/AuthContext";
import { useSavedProducts } from "@/contexts/SavedProductsContext";
import AccountPage from "@/app/[locale]/account/page";

const mockedUseAuth = vi.mocked(useAuth);
const mockedUseSavedProducts = vi.mocked(useSavedProducts);
const product = (id: string): ProductResponse => ({
  id, name: id, description: null, safety_warnings: null, care_instructions: null, materials: null, days_to_craft: null,
  price_cents: 1000, effective_price_cents: 1000, discount_percent: null, discount_active: false,
  category: null, category_name: null, product_type: "candles", product_type_name: "Candles", labels: [], images: [],
  primary_image_url: null, primary_thumbnail_url: null, stock: 2, can_order: true, available_now: true,
  availability_status: "in_stock", ships_when_complete: true, is_active: true, is_featured: false,
  created_at: "2026-01-01", updated_at: "2026-01-01",
});
function savedState(ids: string[]) {
  return {
    ...mockedUseSavedProducts(),
    savedProducts: ids.map(product), savedProductIds: new Set(ids), savedCount: ids.length,
  };
}

describe("AccountPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedUseSavedProducts.mockReturnValue({
      savedProducts: [],
      savedProductIds: new Set(),
      savedCount: 0,
      isLoading: false,
      isReady: true,
      loadError: null,
      pendingProductIds: new Set(),
      actionErrors: {},
      retrySavedAction: vi.fn(),
      isSaved: vi.fn(),
      toggleSaved: vi.fn(),
      refreshSavedProducts: vi.fn(),
    });
  });

  describe("authenticated view", () => {
    beforeEach(() => {
      mockedUseAuth.mockReturnValue({
        user: {
          id: "user-001",
          email: "marie@ateliermarie.com",
          name: "Marie",
          avatar_url: "https://example.com/avatar.jpg",
          is_admin: false,
        },
        isAuthenticated: true,
        isLoading: false,
        error: null,
        isLoggingOut: false,
        logoutError: null,
        login: mockLogin,
        logout: vi.fn().mockResolvedValue(true),
        loginComplete: vi.fn(),
      });
    });

    it("shows user name and email", () => {
      renderWithIntl(<AccountPage />);
      expect(screen.getByText("Marie")).toBeInTheDocument();
      expect(screen.getByText("marie@ateliermarie.com")).toBeInTheDocument();
    });

    it("shows avatar image", () => {
      renderWithIntl(<AccountPage />);
      const img = screen.getByRole("img");
      // next/image proxies external URLs through /_next/image?url=<encoded>&...
      expect(img.getAttribute("src")).toContain(
        encodeURIComponent("https://example.com/avatar.jpg"),
      );
    });

    it("shows My Orders link", () => {
      renderWithIntl(<AccountPage />);
      expect(screen.getByText("My Orders")).toHaveAttribute("href", "/en/orders");
    });

    it("shows saved products section", () => {
      renderWithIntl(<AccountPage />);
      expect(screen.getByText("Saved Products")).toBeInTheDocument();
      expect(screen.getByText("No saved products yet")).toBeInTheDocument();
    });

    it("preserves Bulgarian account destinations", () => {
      render(<NextIntlClientProvider locale="bg" messages={bgMessages}><AccountPage /></NextIntlClientProvider>);
      expect(screen.getByRole("link", { name: bgMessages.auth.myOrders })).toHaveAttribute("href", "/bg/orders");
      expect(screen.getByRole("link", { name: bgMessages.auth.browseProducts })).toHaveAttribute("href", "/bg/products");
    });

    it("shows load failure instead of empty guidance and retries", async () => {
      const refresh = vi.fn().mockResolvedValue(undefined);
      mockedUseSavedProducts.mockReturnValue({ ...savedState([]), isReady: false, loadError: enMessages.auth.savedProductsLoadFailed, refreshSavedProducts: refresh });
      renderWithIntl(<AccountPage />);
      expect(screen.getByText(enMessages.auth.savedProductsLoadFailed)).toBeInTheDocument();
      expect(screen.queryByText(enMessages.auth.noSavedProducts)).not.toBeInTheDocument();
      expect(screen.queryByText("No saved products yet")).not.toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Try again" }));
      expect(refresh).toHaveBeenCalledOnce();
    });

    it("keeps cards and focused controls mounted during background refresh", () => {
      mockedUseSavedProducts.mockReturnValue(savedState(["one", "two"]));
      const view = renderWithIntl(<AccountPage />);
      const button = screen.getByRole("button", { name: "Remove one" });
      button.focus();
      mockedUseSavedProducts.mockReturnValue({ ...savedState(["one", "two"]), isLoading: true });
      view.rerender(<AccountPage />);
      expect(screen.getByRole("button", { name: "Remove one" })).toBe(button);
      expect(button).toHaveFocus();
    });

    it.each([
      { ids: ["one", "two", "three"], removed: "two", remaining: ["one", "three"], next: "three" },
      { ids: ["one", "two"], removed: "two", remaining: ["one"], next: "one" },
      { ids: ["one"], removed: "one", remaining: [], next: null },
    ])("restores useful focus after removing $removed from $ids", ({ ids, removed, remaining, next }) => {
      mockedUseSavedProducts.mockReturnValue(savedState(ids));
      const view = renderWithIntl(<AccountPage />);
      screen.getByRole("button", { name: "Remove " + removed }).focus();
      mockedUseSavedProducts.mockReturnValue(savedState(remaining));
      view.rerender(<AccountPage />);
      const target = next ? screen.getByRole("link", { name: next }) : screen.getByRole("heading", { name: "Saved Products" });
      expect(target).toHaveFocus();
    });

    it("does not move focus when the customer moved elsewhere before removal", () => {
      mockedUseSavedProducts.mockReturnValue(savedState(["one", "two"]));
      const view = renderWithIntl(<AccountPage />);
      screen.getByRole("button", { name: "Remove one" }).focus();
      const browse = screen.getByRole("link", { name: "Browse products" });
      browse.focus();
      mockedUseSavedProducts.mockReturnValue(savedState(["two"]));
      view.rerender(<AccountPage />);
      expect(browse).toHaveFocus();
    });
  });

  describe("anonymous view", () => {
    beforeEach(() => {
      mockedUseAuth.mockReturnValue({
        user: null,
        isAuthenticated: false,
        isLoading: false,
        error: null,
        isLoggingOut: false,
        logoutError: null,
        login: mockLogin,
        logout: vi.fn().mockResolvedValue(true),
        loginComplete: vi.fn(),
      });
    });

    it("shows sign in prompt", () => {
      renderWithIntl(<AccountPage />);
      expect(
        screen.getByText("Sign in to view your account and order history"),
      ).toBeInTheDocument();
    });

    it("shows Sign In with Google button that calls login", async () => {
      const user = userEvent.setup();
      renderWithIntl(<AccountPage />);

      const button = screen.getByText("Sign In with Google");
      await user.click(button);
      expect(mockLogin).toHaveBeenCalled();
    });
  });

  describe("loading state", () => {
    it("shows skeleton while loading", () => {
      mockedUseAuth.mockReturnValue({
        user: null,
        isAuthenticated: false,
        isLoading: true,
        error: null,
        isLoggingOut: false,
        logoutError: null,
        login: mockLogin,
        logout: vi.fn().mockResolvedValue(true),
        loginComplete: vi.fn(),
      });

      renderWithIntl(<AccountPage />);
      // Should not show the sign-in prompt or user info
      expect(screen.queryByText("Sign In with Google")).not.toBeInTheDocument();
      expect(
        screen.queryByText("marie@ateliermarie.com"),
      ).not.toBeInTheDocument();
    });
  });
});
