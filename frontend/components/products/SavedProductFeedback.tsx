"use client";

import { useLayoutEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import { useOptionalSavedProducts } from "@/contexts/SavedProductsContext";
import { cn } from "@/lib/utils";

export function savedProductFeedbackId(productId: string): string {
  return `saved-product-feedback-${encodeURIComponent(productId)}`;
}

function findSaveControl(feedback: HTMLElement, productId: string): HTMLButtonElement | undefined {
  for (let parent = feedback.parentElement; parent; parent = parent.parentElement) {
    const control = Array.from(parent.querySelectorAll<HTMLButtonElement>("button[data-save-product-id]"))
      .find((button) => button.dataset.saveProductId === productId);
    if (control) return control;
  }
}

export function SavedProductFeedback({ productId, className }: { productId: string; className?: string }) {
  const t = useTranslations("products");
  const savedProducts = useOptionalSavedProducts();
  const actionError = savedProducts?.actionErrors[productId];
  const message = actionError?.message ?? savedProducts?.loadError;
  const focusedRetry = useRef<{ button: HTMLButtonElement; control?: HTMLButtonElement } | null>(null);
  useLayoutEffect(() => {
    if (message || !focusedRetry.current) return;
    const { button, control } = focusedRetry.current;
    focusedRetry.current = null;
    if (!button.isConnected && control?.isConnected && !control.disabled && document.activeElement === document.body) {
      control.focus();
    }
  }, [message]);
  if (!savedProducts || !message) return null;
  const pending = actionError
    ? savedProducts.pendingProductIds.has(productId) || !savedProducts.isReady
    : savedProducts.isLoading;

  async function retry() {
    if (pending || !savedProducts) return;
    if (actionError) await savedProducts.retrySavedAction(productId);
    else await savedProducts.refreshSavedProducts();
  }

  return (
    <div id={savedProductFeedbackId(productId)} className={cn("mt-2 space-y-1 text-sm text-error", className)}>
      <p role={actionError ? "alert" : undefined}>{message}</p>
      <button
        type="button"
        aria-disabled={pending}
        aria-busy={pending}
        onClick={() => void retry()}
        onFocus={(event) => { focusedRetry.current = { button: event.currentTarget, control: findSaveControl(event.currentTarget, productId) }; }}
        onBlur={() => { focusedRetry.current = null; }}
        className="min-h-11 rounded-brand font-medium underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus aria-disabled:cursor-wait aria-disabled:opacity-60"
      >
        {t("retrySavedAction")}
      </button>
    </div>
  );
}
