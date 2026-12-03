import React from "react";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { vi, describe, it, expect, beforeEach } from "vitest";
import { renderWithIntl } from "../test-utils";

const mockRefreshCart = vi.fn();

vi.mock("@/contexts/CartContext", () => ({
  useCart: () => ({ refreshCart: mockRefreshCart }),
}));

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "test-order-123" }),
  useSearchParams: () => new URLSearchParams("token=return-token"),
}));

vi.mock("@/lib/api", () => ({
  getOrder: vi.fn(),
}));

vi.mock("next/link", () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/",
}));

import { getOrder } from "@/lib/api";
import { ApiError } from "@/lib/api-client";
import type { OrderResponse } from "@/lib/types";
import OrderConfirmationPage from "@/app/[locale]/orders/[id]/confirmation/page";

const mockedGetOrder = vi.mocked(getOrder);

describe("Order Confirmation Page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("NEXT_PUBLIC_BANK_IBAN", "BG80BNBG96611020345678");
    vi.stubEnv("NEXT_PUBLIC_BANK_BIC", "BNBGBGSD");
    vi.stubEnv("NEXT_PUBLIC_BANK_NAME", "Test Bank");
  });

  it("shows loading skeleton initially", () => {
    mockedGetOrder.mockImplementation(() => new Promise(() => {})); // never resolves
    renderWithIntl(<OrderConfirmationPage />);
    // Skeleton elements are rendered during loading
    const skeletons = document.querySelectorAll('[class*="animate"]');
    expect(skeletons.length).toBeGreaterThan(0);
  });

  it("shows order details after fetch", async () => {
    mockedGetOrder.mockResolvedValue({
      id: "test-order-123",
      status: "pending",
      payment_method: "cod",
      payment_status: "cod_pending",
      stripe_checkout_url: null,
      items_total_cents: 5000,
      shipping_cents: 0,
      shipping_price_source: "live",
      shipping_is_fallback: false,
      total_cents: 5000,
      customer_email: "buyer@example.com",
      customer_name: "Test Buyer",
      delivery_method: "door",
      delivery_courier: "speedy",
      delivery_details: {
        courier: "speedy",
        city: "Sofia",
        postal_code: "1000",
        street: "123 Main St",
        building: null,
        apartment: null,
        phone: "+359888123456",
      },
      notes: null,
      items: [
        { product_id: "candle-1", product_name: "Rose Candle", price_cents: 2500, quantity: 2 },
      ],
      tracking_number: null,
      tracking_carrier: null,
      tracking_url: null,
      courier_status: null,
      label_url: null,
      created_at: "2026-07-01T00:00:00Z",
      updated_at: "2026-07-01T00:00:00Z",
    });

    renderWithIntl(<OrderConfirmationPage />);

    await waitFor(() => {
      expect(screen.getByText(/thank you for your order/i)).toBeInTheDocument();
    });
    expect(screen.getByText("Rose Candle")).toBeInTheDocument();
    expect(screen.getByText(/buyer@example.com/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Terms & Conditions" })).toHaveAttribute(
      "href",
      "/terms"
    );
    expect(screen.getByRole("link", { name: "Privacy Policy" })).toHaveAttribute(
      "href",
      "/privacy"
    );
    expect(screen.getByText("Subtotal")).toBeInTheDocument();
    expect(screen.getAllByText("Delivery").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Free")).toBeInTheDocument();
    expect(screen.getAllByText("€50.00").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("Order received. Payment will be collected on delivery.")).toBeInTheDocument();
    expect(mockedGetOrder).toHaveBeenCalledWith("test-order-123", "return-token");
  });

  it.each([
    ["paid", "Payment received"],
    ["pending", "Payment processing"],
    ["failed", "Payment failed"],
  ] as const)("shows card payment status from fetched %s response", async (paymentStatus, message) => {
    mockedGetOrder.mockResolvedValue({
      id: "test-order-123",
      status: "pending",
      payment_method: "card",
      payment_status: paymentStatus,
      stripe_checkout_url: null,
      items_total_cents: 2500,
      shipping_cents: 0,
      shipping_price_source: "live",
      shipping_is_fallback: false,
      total_cents: 2500,
      customer_email: "buyer@example.com",
      customer_name: "Test Buyer",
      delivery_method: null,
      delivery_courier: null,
      delivery_details: null,
      notes: null,
      items: [
        { product_id: "candle-1", product_name: "Rose Candle", price_cents: 2500, quantity: 1 },
      ],
      tracking_number: null,
      tracking_carrier: null,
      tracking_url: null,
      courier_status: null,
      label_url: null,
      created_at: "2026-07-01T00:00:00Z",
      updated_at: "2026-07-01T00:00:00Z",
    });

    renderWithIntl(<OrderConfirmationPage />);

    expect(await screen.findByText(message)).toBeInTheDocument();
  });

  it("shows bank-transfer instructions for pending bank transfer orders", async () => {
    mockedGetOrder.mockResolvedValue({
      id: "bank-order-123456",
      status: "pending",
      payment_method: "bank_transfer",
      payment_status: "pending",
      stripe_checkout_url: null,
      items_total_cents: 2500,
      shipping_cents: 500,
      shipping_price_source: "live",
      shipping_is_fallback: false,
      total_cents: 3000,
      customer_email: "buyer@example.com",
      customer_name: "Test Buyer",
      delivery_method: null,
      delivery_courier: null,
      delivery_details: null,
      notes: null,
      items: [
        { product_id: "candle-1", product_name: "Rose Candle", price_cents: 2500, quantity: 1 },
      ],
      tracking_number: null,
      tracking_carrier: null,
      tracking_url: null,
      courier_status: null,
      label_url: null,
      created_at: "2026-07-01T00:00:00Z",
      updated_at: "2026-07-01T00:00:00Z",
    });

    renderWithIntl(<OrderConfirmationPage />);

    expect(await screen.findByRole("heading", { name: "Bank transfer instructions" })).toBeInTheDocument();
    expect(screen.getByText("Test Bank")).toBeInTheDocument();
    expect(screen.getByText("BG80BNBG96611020345678")).toBeInTheDocument();
    expect(screen.getByText("BNBGBGSD")).toBeInTheDocument();
    expect(screen.getAllByText("€30.00").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("bank-ord")).toBeInTheDocument();
  });

  it("shows 'Order not found' on error", async () => {
    mockedGetOrder.mockRejectedValue(new ApiError({ error: { code: "NOT_FOUND", message: "Not found", details: null } }));

    renderWithIntl(<OrderConfirmationPage />);

    await waitFor(() => {
      expect(screen.getByText(/order not found/i)).toBeInTheDocument();
    });
  });

  it("calls refreshCart on mount", () => {
    mockedGetOrder.mockResolvedValue({
      id: "test-order-123",
      status: "pending",
      payment_method: "cod",
      payment_status: "cod_pending",
      stripe_checkout_url: null,
      items_total_cents: 5000,
      shipping_cents: 0,
      shipping_price_source: "live",
      shipping_is_fallback: false,
      total_cents: 5000,
      customer_email: "buyer@example.com",
      customer_name: null,
      delivery_method: null,
      delivery_courier: null,
      delivery_details: null,
      notes: null,
      items: [],
      tracking_number: null,
      tracking_carrier: null,
      tracking_url: null,
      courier_status: null,
      label_url: null,
      created_at: "2026-07-01T00:00:00Z",
      updated_at: "2026-07-01T00:00:00Z",
    });

    renderWithIntl(<OrderConfirmationPage />);
    expect(mockRefreshCart).toHaveBeenCalled();
  });
});

function pendingCard(overrides: Partial<OrderResponse> = {}): OrderResponse {
  return {
    id: "test-order-123", status: "pending", payment_method: "card", payment_status: "pending",
    reserved_until: new Date(Date.now() + 900000).toISOString(),
    items: [{ product_id: "candle-1", product_name: "Rose Candle", price_cents: 2500, quantity: 1 }],
    items_total_cents: 2500, shipping_cents: 400, total_cents: 2900,
    customer_email: "buyer@example.com", delivery_method: null,
    ...overrides,
  } as OrderResponse;
}

describe("Confirmation payment recovery", () => {
  beforeEach(() => vi.clearAllMocks());

  it("offers recovery with a preserved token and uses single navigation elements", async () => {
    mockedGetOrder.mockResolvedValue(pendingCard());
    const { container } = renderWithIntl(<OrderConfirmationPage />);
    const retry = await screen.findByRole("link", { name: "Continue payment" });
    expect(retry).toHaveAttribute("href", "/orders/test-order-123/retry-payment?payment_return_token=return-token");
    expect(screen.getByRole("link", { name: "View order" })).toHaveAttribute("href", "/orders/test-order-123?payment_return_token=return-token");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("payment not yet confirmed");
    expect(container.querySelector("a button")).toBeNull();
  });

  it("retains order details after a failed refresh and can refresh to paid", async () => {
    mockedGetOrder.mockResolvedValueOnce(pendingCard())
      .mockRejectedValueOnce(new ApiError({ error: { code: "NETWORK_ERROR", message: "offline", details: null } }))
      .mockResolvedValueOnce(pendingCard({ payment_status: "paid" }));
    renderWithIntl(<OrderConfirmationPage />);
    await screen.findByText("Rose Candle");
    fireEvent.click(screen.getByRole("button", { name: "Refresh payment status" }));
    await screen.findByRole("alert");
    expect(screen.getByText("Rose Candle")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Refresh payment status" }));
    expect(await screen.findByText("Payment received")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Continue payment" })).not.toBeInTheDocument();
    expect(mockRefreshCart).toHaveBeenCalledTimes(1);
  });

  it.each([
    { status: "cancelled" }, { payment_status: "paid" }, { payment_status: "review_required" },
    { reserved_until: "2020-01-01 12:00:00" },
  ] as Partial<OrderResponse>[])("does not offer payment for terminal or expired orders %j", async (overrides) => {
    mockedGetOrder.mockResolvedValue(pendingCard(overrides));
    renderWithIntl(<OrderConfirmationPage />);
    await screen.findByRole("link", { name: "View order" });
    expect(screen.queryByRole("link", { name: "Continue payment" })).not.toBeInTheDocument();
  });

  it("distinguishes transient initial loading errors and offers refresh", async () => {
    mockedGetOrder.mockRejectedValue(new ApiError({ error: { code: "NETWORK_ERROR", message: "offline", details: null } }));
    renderWithIntl(<OrderConfirmationPage />);
    expect(await screen.findByRole("heading", { name: "Could not load order" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Refresh payment status" })).toBeEnabled();
  });
});
