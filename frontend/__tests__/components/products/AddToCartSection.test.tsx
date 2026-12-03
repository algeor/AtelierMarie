import React from "react";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "../../test-utils";
import { ApiError } from "@/lib/api-client";
import enMessages from "@/messages/en.json";

const mockAddToCart = vi.fn();
const mockOpenDrawer = vi.fn();

vi.mock("@/contexts/CartContext", () => ({
  useCart: () => ({ addToCart: mockAddToCart, openDrawer: mockOpenDrawer }),
}));

vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, href, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a href={href} {...props}>{children}</a>
  ),
}));

import { AddToCartSection } from "@/components/products/AddToCartSection";

function selectThree() {
  fireEvent.click(screen.getByRole("button", { name: "Increase quantity" }));
  fireEvent.click(screen.getByRole("button", { name: "Increase quantity" }));
}

describe("AddToCartSection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAddToCart.mockResolvedValue(undefined);
    window.history.replaceState(null, "", "/en/products/test-candle");
  });

  it("preserves the selected quantity and announces a rejected addition", async () => {
    mockAddToCart.mockRejectedValue(new ApiError({ error: {
      code: "QUANTITY_LIMIT_EXCEEDED", message: "Limit exceeded", details: { max_quantity: 10 },
    } }));
    renderWithIntl(<AddToCartSection productId="test-candle" />);
    selectThree();
    fireEvent.click(screen.getByRole("button", { name: "Add to Cart" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("up to 10 units");
    expect(alert).toHaveTextContent("including those already added");
    expect(screen.getByRole("button", { name: "Add to Cart" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Add to Cart" })).toHaveAccessibleDescription(alert.textContent!);
    expect(screen.getByLabelText("Quantity: 3")).toBeInTheDocument();
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    expect(mockAddToCart).toHaveBeenCalledWith("test-candle", 3);
    expect(mockOpenDrawer).not.toHaveBeenCalled();
  });

  it("retries with the same quantity and resets it only after acceptance", async () => {
    mockAddToCart.mockRejectedValueOnce(new Error("Server error"));
    renderWithIntl(<AddToCartSection productId="test-candle" />);
    selectThree();
    fireEvent.click(screen.getByRole("button", { name: "Add to Cart" }));
    await screen.findByRole("alert");

    fireEvent.click(screen.getByRole("button", { name: "Add to Cart" }));
    await screen.findByRole("button", { name: "Added ✓" });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Added 3 items to cart");
    expect(mockAddToCart).toHaveBeenNthCalledWith(2, "test-candle", 3);
    expect(mockOpenDrawer).toHaveBeenCalledOnce();
    await waitFor(() => expect(screen.getByLabelText("Quantity: 1")).toBeInTheDocument(), { timeout: 2500 });
  });

  it("clears obsolete failure feedback when quantity changes", async () => {
    mockAddToCart.mockRejectedValue(new Error("Server error"));
    renderWithIntl(<AddToCartSection productId="test-candle" />);
    selectThree();
    fireEvent.click(screen.getByRole("button", { name: "Add to Cart" }));
    await screen.findByRole("alert");

    fireEvent.click(screen.getByRole("button", { name: "Decrease quantity" }));
    expect(screen.getByLabelText("Quantity: 2")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("uses localized fallback feedback when the limit metadata is missing", async () => {
    mockAddToCart.mockRejectedValue(new ApiError({ error: {
      code: "QUANTITY_LIMIT_EXCEEDED", message: "Internal error detail", details: null,
    } }));
    renderWithIntl(<AddToCartSection productId="test-candle" />);
    fireEvent.click(screen.getByRole("button", { name: "Add to Cart" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(enMessages.errors.QUANTITY_LIMIT_EXCEEDED);
    expect(screen.queryByText("Internal error detail")).not.toBeInTheDocument();
    expect(mockOpenDrawer).not.toHaveBeenCalled();
  });
});
