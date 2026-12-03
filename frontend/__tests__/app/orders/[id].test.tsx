import React from "react";
import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi, describe, it, expect, beforeEach } from "vitest";
import type { OrderResponse } from "@/lib/types";
import { renderWithIntl } from "../../test-utils";

const navigationState = vi.hoisted(() => ({
  searchParams: new URLSearchParams(),
  orderId: "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d",
}));

vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/",
}));

vi.mock("@/lib/api", () => ({
  getOrder: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: navigationState.orderId }),
  useSearchParams: () => navigationState.searchParams,
}));

vi.mock("next/link", () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

import { getOrder } from "@/lib/api";
import { ApiError } from "@/lib/api-client";
import OrderDetailPage from "@/app/[locale]/orders/[id]/page";

const mockedGetOrder = vi.mocked(getOrder);

const mockOrder: OrderResponse = {
  id: "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d",
  status: "confirmed",
  payment_method: "cod",
  payment_status: "cod_pending",
  stripe_checkout_url: null,
  items_total_cents: 7700,
  shipping_cents: 0,
  shipping_price_source: "live",
  shipping_is_fallback: false,
  total_cents: 7700,
  customer_email: "alice@example.com",
  customer_name: "Alice",
  delivery_method: null,
  delivery_courier: null,
  delivery_details: null,
  notes: null,
  items: [
    { product_id: "p1", product_name: "Lavender Dreams", price_cents: 3200, quantity: 1 },
    { product_id: "p2", product_name: "Midnight Amber", price_cents: 4500, quantity: 1 },
  ],
  tracking_number: null,
  tracking_carrier: null,
  tracking_url: null,
  courier_status: null,
  label_url: null,
  created_at: "2026-07-01T10:00:00Z",
  updated_at: "2026-07-01T10:00:00Z",
};

describe("OrderDetailPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    navigationState.searchParams = new URLSearchParams();
    navigationState.orderId = mockOrder.id;
  });

  it("displays order details", async () => {
    mockedGetOrder.mockResolvedValueOnce(mockOrder);
    renderWithIntl(<OrderDetailPage />);

    await waitFor(() => {
      expect(screen.getByText("Order #a1b2c3d4")).toBeInTheDocument();
    });

    expect(screen.getAllByText("Confirmed").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Lavender Dreams")).toBeInTheDocument();
    expect(screen.getByText("Midnight Amber")).toBeInTheDocument();
    expect(screen.getByText("€77.00")).toBeInTheDocument();
    expect(screen.getByText("alice@example.com")).toBeInTheDocument();
    expect(screen.getByText("Order received. Payment will be collected on delivery.")).toBeInTheDocument();
  });

  it("hides failed card retry link without a return token", async () => {
    mockedGetOrder.mockResolvedValueOnce({
      ...mockOrder,
      payment_method: "card",
      payment_status: "failed",
      reserved_until: new Date(Date.now() + 60_000).toISOString(),
    });
    renderWithIntl(<OrderDetailPage />);

    await waitFor(() => {
      expect(screen.getAllByText("Payment failed").length).toBeGreaterThanOrEqual(2);
    });
    expect(screen.queryByText("Retry payment")).not.toBeInTheDocument();
  });

  it("shows failed card retry link with a return token", async () => {
    navigationState.searchParams = new URLSearchParams("token=return-token");
    mockedGetOrder.mockResolvedValueOnce({
      ...mockOrder,
      payment_method: "card",
      payment_status: "failed",
      reserved_until: new Date(Date.now() + 60_000).toISOString(),
    });
    renderWithIntl(<OrderDetailPage />);

    await waitFor(() => {
      expect(screen.getAllByText("Payment failed").length).toBeGreaterThanOrEqual(2);
    });
    expect(mockedGetOrder).toHaveBeenCalledWith(mockOrder.id, "return-token");
    expect(screen.getByText("Retry payment")).toHaveAttribute(
      "href",
      `/orders/${mockOrder.id}/retry-payment?payment_return_token=return-token`
    );
  });

  it("shows status timeline", async () => {
    mockedGetOrder.mockResolvedValueOnce(mockOrder);
    renderWithIntl(<OrderDetailPage />);

    await waitFor(() => {
      expect(screen.getByText("Pending")).toBeInTheDocument();
    });
    expect(screen.getAllByText("Confirmed").length).toBe(2); // badge + timeline
    expect(screen.getByText("Shipped")).toBeInTheDocument();
    expect(screen.getByText("Delivered")).toBeInTheDocument();
  });

  it.each(["ORDER_NOT_FOUND", "NOT_FOUND"])("shows missing/access presentation for %s", async (code) => {
    mockedGetOrder.mockRejectedValueOnce(new ApiError({ error: { code, message: "Not found", details: null } }));
    renderWithIntl(<OrderDetailPage />);

    await waitFor(() => {
      expect(screen.getByText("Order not found")).toBeInTheDocument();
    });
    expect(screen.getByText("Back to Orders")).toHaveAttribute("href", "/orders");
  });

  it("shows a load error and retries with the same order and token", async () => {
    const user = userEvent.setup();
    navigationState.searchParams = new URLSearchParams("token=return-token");
    mockedGetOrder.mockRejectedValueOnce(new Error("Network offline")).mockResolvedValueOnce(mockOrder);
    renderWithIntl(<OrderDetailPage />);
    expect(await screen.findByText("Could not load order")).toBeInTheDocument();
    expect(screen.queryByText("Order not found")).not.toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("There was a problem loading this order");
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Order #a1b2c3d4")).toBeInTheDocument();
    expect(mockedGetOrder.mock.calls).toEqual([[mockOrder.id, "return-token"], [mockOrder.id, "return-token"]]);
  });

  it.each(["NETWORK_ERROR", "RATE_LIMITED"])("offers recovery for %s", async (code) => {
    mockedGetOrder.mockRejectedValueOnce(new ApiError({ error: { code, message: "Request failed", details: null } }));
    renderWithIntl(<OrderDetailPage />);
    expect(await screen.findByText("Could not load order")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("ignores an older request after navigation to another order", async () => {
    let resolveOld!: (order: OrderResponse) => void;
    mockedGetOrder.mockImplementationOnce(() => new Promise((resolve) => { resolveOld = resolve; }));
    const nextOrder = { ...mockOrder, id: "next-order", customer_email: "next@example.com" };
    mockedGetOrder.mockResolvedValueOnce(nextOrder);
    const { rerender } = renderWithIntl(<OrderDetailPage />);
    navigationState.orderId = nextOrder.id;
    rerender(<OrderDetailPage />);
    expect(await screen.findByText("next@example.com")).toBeInTheDocument();
    await act(async () => { resolveOld(mockOrder); });
    expect(screen.getByText("next@example.com")).toBeInTheDocument();
    expect(screen.queryByText("alice@example.com")).not.toBeInTheDocument();
  });

  it("shows loading skeleton", () => {
    mockedGetOrder.mockReturnValue(new Promise(() => {}));
    renderWithIntl(<OrderDetailPage />);

    // Skeleton elements visible (aria-hidden pulse divs)
    const skeletons = document.querySelectorAll("[aria-hidden='true']");
    expect(skeletons.length).toBeGreaterThan(0);
  });
});
