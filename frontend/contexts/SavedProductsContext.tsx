"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useAuth } from "@/contexts/AuthContext";
import { getSavedProducts, saveProduct, unsaveProduct } from "@/lib/api";
import type { Locale } from "@/i18n/routing";
import type { ProductResponse } from "@/lib/types";

type SavedAction = "save" | "remove";
interface SavedActionError { action: SavedAction; message: string }
interface SavedProductsContextValue {
  savedProducts: ProductResponse[];
  savedProductIds: Set<string>;
  savedCount: number;
  isLoading: boolean;
  isReady: boolean;
  loadError: string | null;
  pendingProductIds: Set<string>;
  actionErrors: Record<string, SavedActionError>;
  isSaved: (productId: string) => boolean;
  toggleSaved: (productId: string) => Promise<void>;
  retrySavedAction: (productId: string) => Promise<void>;
  refreshSavedProducts: () => Promise<void>;
}
interface SavedState {
  scope: string;
  products: ProductResponse[];
  ids: Set<string>;
  isLoading: boolean;
  hasLoaded: boolean;
  loadError: string | null;
  loadErrorNumber: number;
  pending: Set<string>;
  errors: Record<string, SavedActionError>;
  announcement: string;
  announcementNumber: number;
}
function initialState(scope: string): SavedState {
  return { scope, products: [], ids: new Set(), isLoading: false, hasLoaded: false, loadError: null, loadErrorNumber: 0, pending: new Set(), errors: {}, announcement: "", announcementNumber: 0 };
}
const SavedProductsContext = createContext<SavedProductsContextValue | null>(null);

export function SavedProductsProvider({ children }: { children: React.ReactNode }) {
  const locale = useLocale() as Locale;
  const tAuth = useTranslations("auth");
  const tProducts = useTranslations("products");
  const { user, isAuthenticated, isLoading: authLoading, login } = useAuth();
  const identity = authLoading ? "hydrating" : isAuthenticated ? user?.id ?? "authenticated" : "anonymous";
  const scope = identity + ":" + locale;
  const [state, setState] = useState(() => initialState(scope));
  const stateRef = useRef(state);
  const currentScopeRef = useRef(scope);
  const scopeVersion = useRef(0);
  if (currentScopeRef.current !== scope) scopeVersion.current += 1;
  currentScopeRef.current = scope;
  const mountedRef = useRef(true);
  const refreshNumber = useRef(0);
  const pendingActions = useRef(new Map<string, { scope: string; action: SavedAction }>());

  const update = useCallback((updateScope: string, apply: (current: SavedState) => SavedState) => {
    if (!mountedRef.current || currentScopeRef.current !== updateScope) return;
    const current = stateRef.current.scope === updateScope ? stateRef.current : initialState(updateScope);
    const next = apply(current);
    stateRef.current = next;
    setState(next);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; refreshNumber.current += 1; scopeVersion.current += 1; };
  }, []);

  const refreshSavedProducts = useCallback(async () => {
    if (authLoading || !isAuthenticated) return;
    // All visible collection Retry controls share one pending recovery request.
    if (stateRef.current.scope === scope && stateRef.current.loadError && stateRef.current.isLoading) return;
    const requestNumber = ++refreshNumber.current;
    update(scope, (current) => ({ ...current, isLoading: true }));
    try {
      const data = await getSavedProducts(locale, 1, 100);
      if (requestNumber !== refreshNumber.current) return;
      update(scope, (current) => {
        const ids = new Set(data.product_ids);
        let products = data.products;
        for (const [id, pending] of pendingActions.current) {
          if (pending.scope !== scope) continue;
          if (pending.action === "save") ids.add(id);
          else {
            ids.delete(id);
            const retainedCard = current.products.find((product) => product.id === id);
            if (retainedCard && !products.some((product) => product.id === id)) products = [...products, retainedCard];
          }
        }
        return { ...current, ids, products, isLoading: false, hasLoaded: true, loadError: null };
      });
    } catch {
      if (requestNumber !== refreshNumber.current) return;
      update(scope, (current) => ({ ...current, isLoading: false, loadError: tAuth(current.hasLoaded ? "savedProductsRefreshFailed" : "savedProductsLoadFailed"), loadErrorNumber: current.loadErrorNumber + 1 }));
    }
  }, [authLoading, isAuthenticated, locale, scope, tAuth, update]);

  useEffect(() => {
    refreshNumber.current += 1;
    pendingActions.current.clear();
    update(scope, () => initialState(scope));
    if (!authLoading && isAuthenticated) void refreshSavedProducts();
  }, [scope, authLoading, isAuthenticated, refreshSavedProducts, update]);

  const performAction = useCallback(async (productId: string, action: SavedAction) => {
    if (authLoading || currentScopeRef.current !== scope) return;
    if (!isAuthenticated) { login(); return; }
    if (!stateRef.current.hasLoaded || pendingActions.current.has(productId)) return;
    const actionScopeVersion = scopeVersion.current;
    refreshNumber.current += 1;
    pendingActions.current.set(productId, { scope, action });
    update(scope, (current) => {
      const ids = new Set(current.ids);
      if (action === "save") ids.add(productId); else ids.delete(productId);
      return { ...current, ids, pending: new Set([...current.pending, productId]), isLoading: false };
    });
    try {
      if (action === "save") await saveProduct(productId); else await unsaveProduct(productId);
    } catch {
      if (currentScopeRef.current !== scope || scopeVersion.current !== actionScopeVersion || !mountedRef.current) return;
      pendingActions.current.delete(productId);
      update(scope, (current) => {
        const ids = new Set(current.ids);
        if (action === "save") ids.delete(productId); else ids.add(productId);
        const pending = new Set(current.pending);
        pending.delete(productId);
        return { ...current, ids, pending, errors: { ...current.errors, [productId]: { action, message: tProducts(action === "save" ? "saveFailed" : "removeSavedFailed") } } };
      });
      return;
    }
    if (currentScopeRef.current !== scope || scopeVersion.current !== actionScopeVersion || !mountedRef.current) return;
    pendingActions.current.delete(productId);
    update(scope, (current) => {
      const ids = new Set(current.ids);
      if (action === "save") ids.add(productId); else ids.delete(productId);
      const pending = new Set(current.pending);
      pending.delete(productId);
      const errors = { ...current.errors };
      delete errors[productId];
      return { ...current, ids, pending, errors, products: action === "remove" ? current.products.filter((product) => product.id !== productId) : current.products, announcement: tProducts(action === "save" ? "savedConfirmed" : "removedSavedConfirmed"), announcementNumber: current.announcementNumber + 1 };
    });
    await refreshSavedProducts();
  }, [authLoading, isAuthenticated, login, refreshSavedProducts, scope, tProducts, update]);

  const toggleSaved = useCallback(async (productId: string) => {
    await performAction(productId, stateRef.current.ids.has(productId) ? "remove" : "save");
  }, [performAction]);
  const retrySavedAction = useCallback(async (productId: string) => {
    const failed = stateRef.current.errors[productId];
    if (failed) await performAction(productId, failed.action);
  }, [performAction]);
  const displayed = state.scope === scope ? state : initialState(scope);
  const value = useMemo<SavedProductsContextValue>(() => ({
    savedProducts: displayed.products, savedProductIds: displayed.ids, savedCount: displayed.ids.size,
    isLoading: authLoading || (isAuthenticated && !displayed.hasLoaded && !displayed.loadError) || displayed.isLoading,
    isReady: !authLoading && (!isAuthenticated || displayed.hasLoaded), loadError: displayed.loadError,
    pendingProductIds: displayed.pending, actionErrors: displayed.errors,
    isSaved: (productId) => displayed.ids.has(productId), toggleSaved, retrySavedAction, refreshSavedProducts,
  }), [authLoading, displayed, isAuthenticated, refreshSavedProducts, retrySavedAction, toggleSaved]);

  return <SavedProductsContext.Provider value={value}>
    {children}
    <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
      <span key={displayed.announcementNumber}>{displayed.announcement}</span>
    </div>
    <div role={displayed.loadError ? "alert" : undefined} aria-atomic="true" className="sr-only">
      <span key={displayed.loadErrorNumber}>{displayed.loadError}</span>
    </div>
  </SavedProductsContext.Provider>;
}

export function useSavedProducts(): SavedProductsContextValue {
  const context = useContext(SavedProductsContext);
  if (context === null) throw new Error("useSavedProducts must be used within a SavedProductsProvider");
  return context;
}
export function useOptionalSavedProducts(): SavedProductsContextValue | null {
  return useContext(SavedProductsContext);
}
