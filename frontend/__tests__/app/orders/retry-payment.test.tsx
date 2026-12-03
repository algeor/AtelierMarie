import React from "react";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { vi, describe, it, expect, beforeEach } from "vitest";
import { renderWithIntl } from "../../test-utils";
import type { OrderResponse } from "@/lib/types";
import { ApiError } from "@/lib/api-client";

const navigationState = vi.hoisted(() => ({
  searchParams: new URLSearchParams("token=return-token"),
  push: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "test-order-123" }),
  useRouter: () => ({ push: navigationState.push }),
  useSearchParams: () => navigationState.searchParams,
}));
vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}));
vi.mock("@/lib/api", () => ({ createStripeRetrySession: vi.fn(), getOrder: vi.fn() }));
import { createStripeRetrySession, getOrder } from "@/lib/api";
import RetryPaymentPage from "@/app/[locale]/orders/[id]/retry-payment/page";

const mockedRetry = vi.mocked(createStripeRetrySession);
const mockedGetOrder = vi.mocked(getOrder);
function order(overrides: Partial<OrderResponse> = {}): OrderResponse {
  return {
    id: "test-order-123", status: "pending", payment_method: "card", payment_status: "pending",
    reserved_until: new Date(Date.now() + 900000).toISOString(), payment_return_token: "return-token",
    ...overrides,
  } as OrderResponse;
}
function apiError(code: string) {
  return new ApiError({ error: { code, message: code, details: null } });
}

describe("RetryPaymentPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    navigationState.searchParams = new URLSearchParams("token=return-token");
    mockedGetOrder.mockResolvedValue(order());
    mockedRetry.mockImplementation(() => new Promise(() => {}));
  });

  it("starts payment only after an explicit click and preserves the token", async () => {
    renderWithIntl(<RetryPaymentPage />);
    const button = await screen.findByRole("button", { name: "Continue payment" });
    expect(mockedRetry).not.toHaveBeenCalled();
    fireEvent.click(button);
    fireEvent.click(button);
    expect(mockedRetry).toHaveBeenCalledTimes(1);
    expect(mockedRetry).toHaveBeenCalledWith("test-order-123", "return-token");
    expect(button).toBeDisabled();
    expect(screen.getByRole("link", { name: "View order" })).toHaveAttribute(
      "href", "/orders/test-order-123?payment_return_token=return-token"
    );
  });

  it("offers another attempt after a transient error", async () => {
    mockedRetry.mockRejectedValueOnce(apiError("STRIPE_ERROR"));
    renderWithIntl(<RetryPaymentPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Continue payment" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Please try again");
    fireEvent.click(screen.getByRole("button", { name: "Continue payment" }));
    expect(mockedRetry).toHaveBeenCalledTimes(2);
  });

  it("uses client navigation for a local mock confirmation so its order survives", async () => {
    mockedRetry.mockResolvedValueOnce({
      stripe_checkout_url: "/en/orders/test-order-123/confirmation?token=return-token",
    });
    renderWithIntl(<RetryPaymentPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Continue payment" }));
    await waitFor(() => expect(navigationState.push).toHaveBeenCalledWith(
      "/en/orders/test-order-123/confirmation?token=return-token",
    ));
  });

  it.each(["ALREADY_PAID", "INVALID_PAYMENT_STATE", "NOT_FOUND"])("stops retries after %s", async (code) => {
    mockedRetry.mockRejectedValueOnce(apiError(code));
    renderWithIntl(<RetryPaymentPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Continue payment" }));
    await screen.findByRole("alert");
    expect(screen.queryByRole("button", { name: "Continue payment" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Refresh payment status" })).toBeEnabled();
  });

  it.each([
    { payment_status: "paid" }, { status: "cancelled" }, { payment_method: "cod" },
    { reserved_until: "2020-01-01 12:00:00" }, { reserved_until: null },
  ] as Partial<OrderResponse>[])("does not offer payment for an ineligible order %j", async (overrides) => {
    mockedGetOrder.mockResolvedValue(order(overrides));
    renderWithIntl(<RetryPaymentPage />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Refresh payment status" })).toBeEnabled());
    expect(screen.queryByRole("button", { name: "Continue payment" })).not.toBeInTheDocument();
    expect(mockedRetry).not.toHaveBeenCalled();
  });

  it("uses an authorized response token when the query token is missing", async () => {
    navigationState.searchParams = new URLSearchParams();
    renderWithIntl(<RetryPaymentPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Continue payment" }));
    expect(mockedRetry).toHaveBeenCalledWith("test-order-123", "return-token");
  });

  it("refreshes persisted status without creating a payment", async () => {
    mockedGetOrder.mockResolvedValueOnce(order()).mockResolvedValueOnce(order({ payment_status: "paid" }));
    renderWithIntl(<RetryPaymentPage />);
    await screen.findByRole("button", { name: "Continue payment" });
    fireEvent.click(screen.getByRole("button", { name: "Refresh payment status" }));
    expect(await screen.findByText("Payment received")).toBeInTheDocument();
    expect(mockedRetry).not.toHaveBeenCalled();
  });
});
