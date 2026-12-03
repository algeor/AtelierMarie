import React from "react";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { vi, describe, it, expect, beforeEach } from "vitest";
import { renderWithIntl } from "../../test-utils";
import { NextIntlClientProvider } from "next-intl";
import bgMessages from "@/messages/bg.json";
import enMessages from "@/messages/en.json";
import { ApiError } from "@/lib/api-client";

const mockAddToCart = vi.fn();
const mockOpenDrawer = vi.fn();
const mockTrackAnalytics = vi.fn();

vi.mock("@/lib/analytics", () => ({
  trackAnalytics: (...args: unknown[]) => mockTrackAnalytics(...args),
}));

vi.mock("@/contexts/CartContext", () => ({
  useCart: () => ({
    addToCart: mockAddToCart,
    openDrawer: mockOpenDrawer,
  }),
}));

import { AddToCartButton } from "@/components/cart/AddToCartButton";

describe("AddToCartButton", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAddToCart.mockResolvedValue(undefined);
    window.history.replaceState(null, "", "/en/products");
  });

  it("shows 'Add to Cart' text when idle", () => {
    renderWithIntl(<AddToCartButton productId="test-candle" availableNow />);
    expect(screen.getByRole("button")).toHaveAccessibleName("Add to Cart");
  });

  it("keeps ordering enabled and shows crafted-later copy when unavailable now", () => {
    renderWithIntl(<AddToCartButton productId="test-candle" availableNow={false} />);
    expect(screen.getByRole("button")).toHaveTextContent("Add to Cart");
    expect(screen.getByText(/crafted and shipped once ready/i)).toBeInTheDocument();
  });

  it("calls addToCart and openDrawer on click", async () => {
    renderWithIntl(<AddToCartButton productId="test-candle" availableNow />);
    fireEvent.click(screen.getByRole("button"));
    await waitFor(() => {
      expect(mockAddToCart).toHaveBeenCalledWith("test-candle", 1);
    });
    await waitFor(() => {
      expect(mockOpenDrawer).toHaveBeenCalled();
    });
  });

  it("button is disabled while loading", async () => {
    mockAddToCart.mockImplementation(
      () => new Promise((resolve) => setTimeout(resolve, 1000))
    );
    renderWithIntl(<AddToCartButton productId="test-candle" availableNow />);
    fireEvent.click(screen.getByRole("button"));
    expect(screen.getByRole("button")).toBeDisabled();
  });

  it("retains the product name while pending and after adding in Bulgarian", async () => {
    let resolveAdd!: () => void;
    mockAddToCart.mockImplementation(() => new Promise<void>((resolve) => { resolveAdd = resolve; }));
    renderWithIntl(
      <NextIntlClientProvider locale="bg" messages={bgMessages}>
        <AddToCartButton productId="test-candle" productName="Свещ" />
      </NextIntlClientProvider>,
    );
    const button = screen.getByRole("button", { name: "Добави в кошницата: Свещ" });
    fireEvent.click(button);
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-busy", "true");
    expect(button).toHaveAccessibleName("Добави в кошницата: Свещ");
    resolveAdd();
    await waitFor(() => expect(button).toHaveAccessibleName("Добавено: Свещ"));
  });

  it("explains a rejected quantity limit without showing success or opening the cart", async () => {
    mockAddToCart.mockRejectedValue(new ApiError({ error: {
      code: "QUANTITY_LIMIT_EXCEEDED", message: "Limit exceeded", details: { max_quantity: 7 },
    } }));
    renderWithIntl(<AddToCartButton productId="test-candle" quantity={3} />);
    fireEvent.click(screen.getByRole("button"));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("up to 7 units");
    expect(alert).toHaveTextContent("including those already added");
    expect(screen.getByRole("button")).toHaveAccessibleDescription(alert.textContent!);
    expect(screen.getByRole("button")).toHaveTextContent("Add to Cart");
    expect(screen.getByRole("button")).toBeEnabled();
    expect(mockOpenDrawer).not.toHaveBeenCalled();
    expect(mockTrackAnalytics).not.toHaveBeenCalled();
  });

  it("clears failure feedback and reports success only when retry is accepted", async () => {
    mockAddToCart.mockRejectedValueOnce(new Error("Internal server detail"));
    renderWithIntl(<AddToCartButton productId="test-candle" quantity={3} />);
    fireEvent.click(screen.getByRole("button"));
    expect(await screen.findByRole("alert")).toHaveTextContent(enMessages.errors.UNKNOWN);
    expect(screen.queryByText("Internal server detail")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button"));
    await waitFor(() => expect(screen.getByRole("button")).toHaveTextContent("Added"));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(mockAddToCart).toHaveBeenNthCalledWith(2, "test-candle", 3);
    expect(mockOpenDrawer).toHaveBeenCalledOnce();
    expect(mockTrackAnalytics).toHaveBeenCalledOnce();
    expect(mockTrackAnalytics).toHaveBeenCalledWith("add_to_cart", { product_id: "test-candle", quantity: 3 });
  });

  it("shows quantity-limit feedback in Bulgarian", async () => {
    window.history.replaceState(null, "", "/bg/products");
    mockAddToCart.mockRejectedValue(new ApiError({ error: {
      code: "QUANTITY_LIMIT_EXCEEDED", message: "Limit exceeded", details: { max_quantity: 10 },
    } }));
    renderWithIntl(
      <NextIntlClientProvider locale="bg" messages={bgMessages}>
        <AddToCartButton productId="test-candle" />
      </NextIntlClientProvider>,
    );
    fireEvent.click(screen.getByRole("button"));
    expect(await screen.findByRole("alert")).toHaveTextContent("най-много 10 броя");
    expect(screen.getByRole("button")).toHaveTextContent("Добави в кошницата");
  });
});
