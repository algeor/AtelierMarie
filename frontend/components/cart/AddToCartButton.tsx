"use client";

import { useState, useCallback, useEffect, useId } from "react";
import { useTranslations } from "next-intl";
import { useCart } from "@/contexts/CartContext";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";
import { trackAnalytics } from "@/lib/analytics";
import { ApiError } from "@/lib/api-client";
import { useLocalizedError } from "@/lib/useLocalizedError";

interface AddToCartButtonProps {
  productId: string;
  productName?: string;
  canOrder?: boolean;
  availableNow?: boolean;
  quantity?: number;
  className?: string;
  disabled?: boolean;
  tabIndex?: number;
  showCraftedLaterNote?: boolean;
}

export function AddToCartButton({
  productId,
  productName,
  canOrder = true,
  availableNow = true,
  quantity = 1,
  className,
  disabled = false,
  tabIndex,
  showCraftedLaterNote = true,
}: AddToCartButtonProps) {
  const t = useTranslations("products");
  const getLocalizedError = useLocalizedError();
  const { addToCart, openDrawer } = useCart();
  const [status, setStatus] = useState<"idle" | "loading" | "success">("idle");
  const [error, setError] = useState<string | null>(null);
  const errorId = useId();
  const isCraftedLater = canOrder && !availableNow;

  useEffect(() => setError(null), [productId, quantity]);

  const handleClick = useCallback(
    async (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();

      if (disabled || status !== "idle" || !canOrder) return;

      setError(null);
      setStatus("loading");
      try {
        await addToCart(productId, quantity);
        trackAnalytics("add_to_cart", { product_id: productId, quantity });
        setStatus("success");
        openDrawer();
        setTimeout(() => setStatus("idle"), 1500);
      } catch (error) {
        const maxQuantity = error instanceof ApiError ? error.details?.max_quantity : undefined;
        setError(
          error instanceof ApiError && error.code === "QUANTITY_LIMIT_EXCEEDED" &&
          typeof maxQuantity === "number" && Number.isInteger(maxQuantity) && maxQuantity > 0
            ? t("cartQuantityLimit", { max: maxQuantity })
            : getLocalizedError(error instanceof ApiError ? error.code : "UNKNOWN"),
        );
        setStatus("idle");
      }
    },
    [addToCart, canOrder, disabled, getLocalizedError, openDrawer, productId, quantity, status, t]
  );

  return (
    <div className="space-y-1.5">
      <Button
        onClick={handleClick}
        disabled={disabled || status !== "idle" || !canOrder}
        tabIndex={tabIndex}
        isLoading={status === "loading"}
        aria-label={productName
          ? t(status === "success" ? "addedNamedProduct" : "addNamedProductToCart", { name: productName })
          : undefined}
        aria-describedby={error ? errorId : undefined}
        className={cn("w-full sm:w-auto", className)}
      >
        {status === "success" ? (
          <span className="inline-flex items-center gap-1.5">
            <svg
              className="w-5 h-5 motion-safe:animate-checkmark"
              viewBox="0 0 20 20"
              fill="currentColor"
              aria-hidden="true"
            >
              <path
                fillRule="evenodd"
                d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
                clipRule="evenodd"
              />
            </svg>
            {t("added")}
          </span>
        ) : (
          t("addToCart")
        )}
      </Button>
      {error && (
        <p id={errorId} role="alert" className="text-sm leading-5 text-error">
          {error}
        </p>
      )}
      {showCraftedLaterNote && isCraftedLater && (
        <p className="text-xs leading-5 text-muted">{t("craftedLaterShort")}</p>
      )}
    </div>
  );
}
