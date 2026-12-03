"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { Link } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { useAuth } from "@/contexts/AuthContext";
import { useSavedProducts } from "@/contexts/SavedProductsContext";
import { UserAvatar } from "@/components/auth/UserAvatar";
import { ProductCard } from "@/components/products/ProductCard";
import { ProductGrid } from "@/components/products/ProductGrid";
import { Skeleton } from "@/components/ui/Skeleton";

export default function AccountPage() {
  const t = useTranslations("auth");
  const { user, isLoading, isAuthenticated, login } = useAuth();
  const {
    savedProducts,
    savedCount,
    isLoading: savedLoading,
    isReady: savedReady,
    loadError,
    refreshSavedProducts,
  } = useSavedProducts();
  const savedSectionRef = useRef<HTMLElement>(null);
  const savedHeadingRef = useRef<HTMLHeadingElement>(null);
  const previousIds = useRef<string[]>([]);
  const focusedCard = useRef<{ id: string; element: HTMLElement } | null>(null);

  async function retryCollection(button: HTMLButtonElement) {
    if (savedLoading) return;
    let ownsFocus = document.activeElement === button;
    const trackFocus = (event: FocusEvent) => {
      if (event.target !== button) ownsFocus = false;
    };
    const trackPointer = (event: PointerEvent) => {
      if (!(event.target instanceof Node) || !button.contains(event.target)) ownsFocus = false;
    };
    document.addEventListener("focusin", trackFocus);
    document.addEventListener("pointerdown", trackPointer);
    try {
      await refreshSavedProducts();
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      if (ownsFocus && !button.isConnected && document.activeElement === document.body) {
        savedHeadingRef.current?.focus();
      }
    } finally {
      document.removeEventListener("focusin", trackFocus);
      document.removeEventListener("pointerdown", trackPointer);
    }
  }

  useEffect(() => {
    function trackFocus(event: FocusEvent) {
      const target = event.target;
      if (!(target instanceof HTMLElement)) return;
      const wrapper = target.closest<HTMLElement>("[data-saved-product-id]");
      focusedCard.current = wrapper && savedSectionRef.current?.contains(wrapper)
        ? { id: wrapper.dataset.savedProductId!, element: target }
        : null;
    }
    function trackPointer(event: PointerEvent) {
      const target = event.target;
      if (target instanceof Element && !target.closest("[data-saved-product-id]")) focusedCard.current = null;
    }
    document.addEventListener("focusin", trackFocus);
    document.addEventListener("pointerdown", trackPointer);
    return () => {
      document.removeEventListener("focusin", trackFocus);
      document.removeEventListener("pointerdown", trackPointer);
    };
  }, []);

  useLayoutEffect(() => {
    const ids = savedProducts.map((product) => product.id);
    const focused = focusedCard.current;
    if (isAuthenticated && focused && !ids.includes(focused.id) && previousIds.current.includes(focused.id)) {
      const active = document.activeElement;
      if (active === focused.element || (active === document.body && !focused.element.isConnected)) {
        const removedIndex = previousIds.current.indexOf(focused.id);
        const nextId = previousIds.current.slice(removedIndex + 1).find((id) => ids.includes(id));
        const previousId = previousIds.current.slice(0, removedIndex).reverse().find((id) => ids.includes(id));
        const targetId = nextId ?? previousId;
        const wrapper = targetId
          ? Array.from(savedSectionRef.current?.querySelectorAll<HTMLElement>("[data-saved-product-id]") ?? []).find((node) => node.dataset.savedProductId === targetId)
          : undefined;
        (wrapper?.querySelector<HTMLAnchorElement>("a[href]") ?? savedHeadingRef.current)?.focus();
      }
      focusedCard.current = null;
    }
    previousIds.current = ids;
  }, [isAuthenticated, savedProducts]);

  if (isLoading) {
    return (
      <main className="bg-page px-4 py-12 text-text">
        <div className="mx-auto max-w-2xl">
          <Skeleton className="mb-8 h-8 w-48" />
          <div className="editorial-soft-panel rounded-brand p-8">
            <div className="flex flex-col items-center gap-4">
              <Skeleton className="h-24 w-24 rounded-full" />
              <Skeleton className="h-6 w-40" />
              <Skeleton className="h-5 w-56" />
            </div>
          </div>
        </div>
      </main>
    );
  }

  if (!isAuthenticated || !user) {
    return (
      <main className="bg-page px-4 py-12 text-text">
        <div className="mx-auto max-w-2xl">
          <div className="editorial-soft-panel rounded-brand p-8 text-center">
            <h1 className="mb-4 font-heading text-2xl text-text">
              {t("myAccount")}
            </h1>
            <p className="mb-6 text-muted">{t("signInToViewAccount")}</p>
            <button
              onClick={login}
              className="inline-flex items-center justify-center rounded-brand bg-primary px-6 py-3 font-medium text-primary-foreground transition-colors duration-fast hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-page"
            >
              {t("signInWithGoogle")}
            </button>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="bg-page px-4 py-12 text-text">
      <div className="mx-auto max-w-5xl">
        <h1 className="mb-8 font-heading text-4xl leading-tight text-text">
          {t("myAccount")}
        </h1>
        <div className="editorial-soft-panel mx-auto max-w-2xl rounded-brand p-8">
          <div className="flex flex-col items-center gap-4">
            <UserAvatar
              name={user.name}
              email={user.email}
              avatarUrl={user.avatar_url}
              alt={user.name ?? t("userAvatar")}
              size="lg"
            />
            <h2 className="text-xl font-medium text-text">
              {user.name ?? t("userFallback")}
            </h2>
            <p className="text-muted">{user.email}</p>

            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <Link
                href="/orders"
                className="inline-flex items-center justify-center rounded-brand bg-primary px-6 py-3 font-medium text-primary-foreground transition-colors duration-fast hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-page"
              >
                {t("myOrders")}
              </Link>
            </div>
          </div>
        </div>

        <section
          ref={savedSectionRef}
          id="saved-products"
          className="mt-12 border-t editorial-divider pt-8"
        >
          <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 ref={savedHeadingRef} tabIndex={-1} className="font-heading text-2xl text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">
                {t("savedProducts")}
              </h2>
              {(savedReady || savedProducts.length > 0) && <p className="mt-1 text-sm text-muted">
                {t("savedProductsCount", { count: savedCount })}
              </p>}
            </div>
            <Link
              href="/products"
              className="w-fit rounded-brand text-sm font-medium text-muted underline-offset-4 transition-colors duration-fast hover:text-text hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-page"
            >
              {t("browseProducts")}
            </Link>
          </div>

          {loadError && (
            <div className="editorial-note-panel mb-5 rounded-brand p-5">
              <p className="text-sm text-error">{loadError}</p>
              <button type="button" aria-disabled={savedLoading} aria-busy={savedLoading} onClick={(event) => void retryCollection(event.currentTarget)} className="mt-2 min-h-11 rounded-brand text-sm font-medium underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus aria-disabled:cursor-wait aria-disabled:opacity-60">
                {t("tryAgain")}
              </button>
            </div>
          )}

          {savedLoading && savedProducts.length === 0 ? (
            <ProductGrid className="lg:grid-cols-3">
              {[1, 2, 3].map((item) => (
                <div key={item} className="space-y-3">
                  <Skeleton className="aspect-[4/5] w-full rounded-brand" />
                  <Skeleton className="h-5 w-3/4" />
                  <Skeleton className="h-5 w-24" />
                </div>
              ))}
            </ProductGrid>
          ) : savedProducts.length > 0 ? (
            <ProductGrid className="lg:grid-cols-3">
              {savedProducts.map((product) => (
                <div key={product.id} data-saved-product-id={product.id}>
                  <ProductCard product={product} />
                </div>
              ))}
            </ProductGrid>
          ) : !loadError && savedReady ? (
            <div className="editorial-note-panel rounded-brand p-5">
              <p className="text-sm leading-6 text-muted">
                {t("noSavedProducts")}
              </p>
            </div>
          ) : null}
        </section>
      </div>
    </main>
  );
}
