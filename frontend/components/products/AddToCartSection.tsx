"use client";

import { useState, useId } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { useCart } from "@/contexts/CartContext";
import { Button } from "@/components/ui/Button";
import { PurchaseAssurance } from "@/components/commerce/PurchaseAssurance";
import { QuantitySelector } from "./QuantitySelector";
import { ApiError } from "@/lib/api-client";
import { useLocalizedError } from "@/lib/useLocalizedError";

interface AddToCartSectionProps {
  productId: string;
  canOrder?: boolean;
  availableNow?: boolean;
  shipsWhenComplete?: boolean;
}

export function AddToCartSection({
  productId,
  canOrder = true,
  availableNow = true,
  shipsWhenComplete = true,
}: AddToCartSectionProps) {
  const t = useTranslations("products");
  const getLocalizedError = useLocalizedError();
  const { addToCart, openDrawer } = useCart();
  const [quantity, setQuantity] = useState(1);
  const [status, setStatus] = useState<"idle" | "loading" | "success">("idle");
  const [error, setError] = useState<string | null>(null);
  const errorId = useId();
  const isCraftedLater = canOrder && !availableNow;

  async function handleAddToCart() {
    if (status !== "idle" || !canOrder) return;

    setError(null);
    setStatus("loading");
    try {
      await addToCart(productId, quantity);
      setStatus("success");
      openDrawer();
      setTimeout(() => {
        setStatus("idle");
        setQuantity(1);
      }, 1500);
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
  }

  return (
    <div className="flex flex-col gap-4 border-t editorial-divider pt-5">
      <QuantitySelector
        quantity={quantity}
        onQuantityChange={(quantity) => {
          setQuantity(quantity);
          setError(null);
        }}
        maxQuantity={10}
      />

      {isCraftedLater && (
        <div className="rounded-brand border border-border/40 bg-surface/70 px-4 py-3 text-sm leading-6 text-muted">
          <p>{t("craftedLater")}</p>
          {shipsWhenComplete && <p>{t("shipsWhenComplete")}</p>}
        </div>
      )}

      <Button
        onClick={handleAddToCart}
        disabled={!canOrder || status !== "idle"}
        isLoading={status === "loading"}
        aria-describedby={error ? errorId : undefined}
        size="lg"
        className="w-full sm:w-auto"
      >
        {status === "success" ? `${t("added")} ✓` : t("addToCart")}
      </Button>

      {error && (
        <p id={errorId} role="alert" className="text-sm leading-5 text-error">
          {error}
        </p>
      )}

      <PurchaseAssurance />

      <Link
        href="/faq#care"
        className="w-fit rounded-brand text-sm font-medium text-muted underline-offset-4 transition-colors duration-fast hover:text-text hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-page"
      >
        {t("questions")}
      </Link>

      {/* Screen reader announcement */}
      <div aria-live="polite" role="status" className="sr-only">
        {status === "success" ? t("addedToCart", { count: quantity }) : ""}
      </div>
    </div>
  );
}
