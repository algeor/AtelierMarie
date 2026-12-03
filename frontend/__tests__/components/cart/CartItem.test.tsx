import React from "react";
import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CartItem } from "@/components/cart/CartItem";
import type { CartItemResponse } from "@/lib/types";
import { renderWithIntl } from "../../test-utils";

const item: CartItemResponse = {
  product_id: "rose-candle",
  quantity: 2,
  added_at: "2026-01-01T00:00:00Z",
  product: {
    id: "rose-candle",
    name: "Rose Candle",
    description: null,
    safety_warnings: null,
    care_instructions: null,
    materials: null,
    days_to_craft: null,
    price_cents: 2000,
    effective_price_cents: 2000,
    discount_percent: null,
    discount_active: false,
    category: null,
    category_name: null,
    product_type: "candle",
    product_type_name: "Candle",
    labels: [],
    images: [],
    primary_image_url: null,
    primary_thumbnail_url: null,
    stock: 1,
    can_order: true,
    available_now: false,
    availability_status: "crafted_later",
    ships_when_complete: true,
    is_active: true,
    is_featured: false,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  },
};

describe("CartItem", () => {
  it("identifies each product's quantity and remove actions", () => {
    const onUpdateQuantity = vi.fn();
    const onRemove = vi.fn();
    const secondItem = {
      ...item,
      product_id: "lavender-candle",
      product: { ...item.product, id: "lavender-candle", name: "Lavender Candle" },
    };
    renderWithIntl(
      <>
        <CartItem item={item} onUpdateQuantity={onUpdateQuantity} onRemove={onRemove} />
        <CartItem item={secondItem} onUpdateQuantity={onUpdateQuantity} onRemove={onRemove} />
      </>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Increase quantity of Rose Candle" }));
    expect(onUpdateQuantity).toHaveBeenLastCalledWith("rose-candle", 3);
    fireEvent.click(screen.getByRole("button", { name: "Decrease quantity of Lavender Candle" }));
    expect(onUpdateQuantity).toHaveBeenLastCalledWith("lavender-candle", 1);
    fireEvent.click(screen.getByRole("button", { name: "Remove Lavender Candle from cart" }));
    expect(onRemove).toHaveBeenCalledWith("lavender-candle");
  });

  it("prevents reducing quantity below one", () => {
    const onUpdateQuantity = vi.fn();
    renderWithIntl(
      <CartItem item={{ ...item, quantity: 1 }} onUpdateQuantity={onUpdateQuantity} onRemove={vi.fn()} />,
    );
    const decrease = screen.getByRole("button", { name: "Decrease quantity of Rose Candle" });
    expect(decrease).toBeDisabled();
    fireEvent.click(decrease);
    expect(onUpdateQuantity).not.toHaveBeenCalled();
  });

  it("allows made-later quantities up to ten and stops at the limit", () => {
    const onUpdateQuantity = vi.fn();
    const onRemove = vi.fn();
    const { rerender } = renderWithIntl(
      <CartItem item={{ ...item, quantity: 9 }} onUpdateQuantity={onUpdateQuantity} onRemove={onRemove} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Increase quantity of Rose Candle" }));
    expect(onUpdateQuantity).toHaveBeenCalledWith("rose-candle", 10);

    rerender(
      <CartItem item={{ ...item, quantity: 10 }} onUpdateQuantity={onUpdateQuantity} onRemove={onRemove} />,
    );
    const increase = screen.getByRole("button", { name: "Increase quantity of Rose Candle" });
    expect(increase).toBeDisabled();
    fireEvent.click(increase);
    expect(onUpdateQuantity).toHaveBeenCalledOnce();
  });
});
