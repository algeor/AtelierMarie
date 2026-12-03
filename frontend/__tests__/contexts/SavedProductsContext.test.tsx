import React from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SavedProductsProvider, useSavedProducts } from "@/contexts/SavedProductsContext";
import { SaveProductButton } from "@/components/products/SaveProductButton";
import { SavedProductFeedback } from "@/components/products/SavedProductFeedback";
import { getSavedProducts, saveProduct, unsaveProduct } from "@/lib/api";
import type { ProductResponse, SavedProductListResponse, UserResponse } from "@/lib/types";
import en from "@/messages/en.json";
import bg from "@/messages/bg.json";

const auth = vi.hoisted(() => ({
  user: { id: "one", name: "Marie", email: "marie@example.com", avatar_url: null, is_admin: false } as UserResponse | null,
  isAuthenticated: true, isLoading: false, login: vi.fn(),
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth }));
vi.mock("@/lib/api", () => ({ getSavedProducts: vi.fn(), saveProduct: vi.fn(), unsaveProduct: vi.fn() }));
const getSaved = vi.mocked(getSavedProducts);
const save = vi.mocked(saveProduct);
const remove = vi.mocked(unsaveProduct);
const product = (id: string): ProductResponse => ({
  id, name: id, description: null, safety_warnings: null, care_instructions: null, materials: null, days_to_craft: null,
  price_cents: 1000, effective_price_cents: 1000, discount_percent: null, discount_active: false,
  category: null, category_name: null, product_type: "candles", product_type_name: "Candles", labels: [], images: [],
  primary_image_url: null, primary_thumbnail_url: null, stock: 2, can_order: true, available_now: true,
  availability_status: "in_stock", ships_when_complete: true, is_active: true, is_featured: false,
  created_at: "2026-01-01", updated_at: "2026-01-01",
});
function collection(ids: string[]): SavedProductListResponse {
  return { products: ids.map(product), product_ids: ids, page: 1, limit: 100, total: ids.length };
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
let saved: ReturnType<typeof useSavedProducts>;
function Consumer({ repeated = false }: { repeated?: boolean }) {
  saved = useSavedProducts();
  return <>
    <div data-testid="products">{saved.savedProducts.map((item) => item.id).join(",")}</div>
    <div data-testid="ids">{Array.from(saved.savedProductIds).sort().join(",")}</div>
    <p>{saved.loadError}</p>
    <SaveProductButton productId="candle" productName="Candle" />
    <SavedProductFeedback productId="candle" />
    {repeated && <><SaveProductButton productId="other" productName="Other" /><SavedProductFeedback productId="other" /></>}
    <button>Outside</button>
  </>;
}
function app(locale: "en" | "bg" = "en", repeated = false) {
  return <NextIntlClientProvider locale={locale} messages={locale === "bg" ? bg : en}>
    <SavedProductsProvider><Consumer repeated={repeated} /></SavedProductsProvider>
  </NextIntlClientProvider>;
}
async function ready() { await waitFor(() => expect(saved.isReady).toBe(true)); }

describe("SavedProductsProvider", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auth.user = { id: "one", name: "Marie", email: "marie@example.com", avatar_url: null, is_admin: false };
    auth.isAuthenticated = true;
    auth.isLoading = false;
    getSaved.mockResolvedValue(collection([]));
    save.mockResolvedValue({ product_id: "candle", saved: true });
    remove.mockResolvedValue({ product_id: "candle", saved: false });
  });

  it("contains initial load failures and recovers with refresh", async () => {
    getSaved.mockRejectedValueOnce(new Error("offline"));
    render(app());
    await waitFor(() => expect(saved.loadError).toBe(en.auth.savedProductsLoadFailed));
    expect(saved.isLoading).toBe(false);
    expect(saved.isReady).toBe(false);
    getSaved.mockResolvedValue(collection(["candle"]));
    await act(async () => { await saved.refreshSavedProducts(); });
    expect(saved.loadError).toBeNull();
    expect(saved.savedProductIds.has("candle")).toBe(true);
  });

  it("keeps existing cards through refresh and refresh failure", async () => {
    getSaved.mockResolvedValueOnce(collection(["candle"]));
    render(app());
    await ready();
    const read = deferred<SavedProductListResponse>();
    getSaved.mockReturnValueOnce(read.promise);
    let refresh!: Promise<void>;
    act(() => { refresh = saved.refreshSavedProducts(); });
    expect(saved.savedProducts.map((item) => item.id)).toEqual(["candle"]);
    await act(async () => { read.reject(new Error("offline")); await refresh; });
    expect(saved.savedProducts.map((item) => item.id)).toEqual(["candle"]);
    expect(saved.loadError).toBe(en.auth.savedProductsRefreshFailed);
  });

  it("shows failed save recovery and retries the same action", async () => {
    save.mockRejectedValueOnce(new Error("offline"));
    render(app());
    await ready();
    await act(async () => { await saved.toggleSaved("candle"); });
    expect(saved.isSaved("candle")).toBe(false);
    expect(screen.getByRole("alert")).toHaveTextContent(en.products.saveFailed);
    expect(screen.getByRole("button", { name: "Save product: Candle" })).toHaveAttribute("aria-describedby", "saved-product-feedback-candle");
    getSaved.mockResolvedValue(collection(["candle"]));
    await act(async () => { await saved.retrySavedAction("candle"); });
    expect(save).toHaveBeenCalledTimes(2);
    expect(remove).not.toHaveBeenCalled();
    expect(saved.isSaved("candle")).toBe(true);
    expect(screen.getByRole("status")).toHaveTextContent(en.products.savedConfirmed);
  });

  it("rolls back failed removal and retries removal", async () => {
    getSaved.mockResolvedValueOnce(collection(["candle"]));
    remove.mockRejectedValueOnce(new Error("offline"));
    render(app());
    await ready();
    await act(async () => { await saved.toggleSaved("candle"); });
    expect(saved.isSaved("candle")).toBe(true);
    expect(saved.savedProducts).toHaveLength(1);
    expect(saved.actionErrors.candle?.action).toBe("remove");
    await act(async () => { await saved.retrySavedAction("candle"); });
    expect(remove).toHaveBeenCalledTimes(2);
    expect(saved.savedProducts).toHaveLength(0);
    expect(screen.getByRole("status")).toHaveTextContent(en.products.removedSavedConfirmed);
  });

  it("retains confirmed writes when their follow-up refresh fails", async () => {
    render(app());
    await ready();
    getSaved.mockRejectedValueOnce(new Error("offline"));
    await act(async () => { await saved.toggleSaved("candle"); });
    expect(saved.isSaved("candle")).toBe(true);
    expect(saved.actionErrors.candle).toBeUndefined();
    expect(saved.loadError).toBe(en.auth.savedProductsRefreshFailed);
    expect(screen.getByRole("status")).toHaveTextContent(en.products.savedConfirmed);
  });

  it("does not overwrite another product's successful mutation on rollback", async () => {
    const failed = deferred<{ product_id: string; saved: boolean }>();
    save.mockImplementation((id) => id === "candle" ? failed.promise : Promise.resolve({ product_id: id, saved: true }));
    render(app());
    await ready();
    let first!: Promise<void>;
    act(() => { first = saved.toggleSaved("candle"); });
    getSaved.mockResolvedValue(collection(["other"]));
    await act(async () => { await saved.toggleSaved("other"); });
    await act(async () => { failed.reject(new Error("offline")); await first; });
    expect(saved.isSaved("other")).toBe(true);
    expect(saved.isSaved("candle")).toBe(false);
  });

  it("prevents duplicate per-product mutations across controls", async () => {
    const pending = deferred<{ product_id: string; saved: boolean }>();
    save.mockReturnValueOnce(pending.promise);
    render(app());
    await ready();
    let first!: Promise<void>;
    act(() => { first = saved.toggleSaved("candle"); void saved.toggleSaved("candle"); });
    expect(save).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Remove from saved products: Candle" })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("button", { name: "Remove from saved products: Candle" })).not.toBeDisabled();
    getSaved.mockResolvedValue(collection(["candle"]));
    await act(async () => { pending.resolve({ product_id: "candle", saved: true }); await first; });
    expect(saved.pendingProductIds.size).toBe(0);
  });

  it("guards hydration and initial saved-ID loading before permitting login or save", async () => {
    auth.isLoading = true;
    auth.isAuthenticated = false;
    const view = render(app());
    expect(screen.getByRole("button", { name: "Save product: Candle" })).toBeDisabled();
    await act(async () => { await saved.toggleSaved("candle"); });
    expect(auth.login).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
    auth.isLoading = false;
    view.rerender(app());
    await act(async () => { await saved.toggleSaved("candle"); });
    expect(auth.login).toHaveBeenCalledOnce();
  });

  it("discards a pending read after logout", async () => {
    const read = deferred<SavedProductListResponse>();
    getSaved.mockReturnValueOnce(read.promise);
    const view = render(app());
    auth.isAuthenticated = false;
    auth.user = null;
    view.rerender(app());
    await act(async () => { read.resolve(collection(["candle"])); });
    expect(saved.savedProductIds.size).toBe(0);
    expect(saved.savedProducts).toHaveLength(0);
  });

  it("discards older refresh responses", async () => {
    render(app());
    await ready();
    const old = deferred<SavedProductListResponse>();
    getSaved.mockReturnValueOnce(old.promise).mockResolvedValueOnce(collection(["new"]));
    let first!: Promise<void>;
    act(() => { first = saved.refreshSavedProducts(); });
    await act(async () => { await saved.refreshSavedProducts(); });
    await act(async () => { old.resolve(collection(["old"])); await first; });
    expect(saved.savedProducts.map((item) => item.id)).toEqual(["new"]);
  });

  it("discards an old user's write after user change", async () => {
    const write = deferred<{ product_id: string; saved: boolean }>();
    save.mockReturnValueOnce(write.promise);
    const view = render(app());
    await ready();
    let first!: Promise<void>;
    act(() => { first = saved.toggleSaved("candle"); });
    auth.user = { ...auth.user!, id: "two" };
    view.rerender(app());
    await ready();
    await act(async () => { write.resolve({ product_id: "candle", saved: true }); await first; });
    expect(saved.isSaved("candle")).toBe(false);
    expect(screen.getByRole("status").textContent).toBe("");
  });

  it("discards an old locale response and translates failures", async () => {
    const read = deferred<SavedProductListResponse>();
    getSaved.mockReturnValueOnce(read.promise).mockRejectedValueOnce(new Error("offline"));
    const view = render(app());
    view.rerender(app("bg"));
    await waitFor(() => expect(saved.loadError).toBe(bg.auth.savedProductsLoadFailed));
    await act(async () => { read.resolve(collection(["old"])); });
    expect(saved.savedProducts).toHaveLength(0);
    expect(saved.loadError).toBe(bg.auth.savedProductsLoadFailed);
  });

  it("offers collection recovery beside every disabled control and announces failure once", async () => {
    const user = userEvent.setup();
    getSaved.mockRejectedValueOnce(new Error("offline"));
    render(app("en", true));
    await waitFor(() => expect(saved.loadError).toBe(en.auth.savedProductsLoadFailed));
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    const retries = screen.getAllByRole("button", { name: en.products.retrySavedAction });
    expect(retries).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Save product: Candle" })).toBeDisabled();
    const reload = deferred<SavedProductListResponse>();
    getSaved.mockReturnValueOnce(reload.promise);
    await user.click(retries[0]!);
    expect(retries[0]).toHaveFocus();
    expect(retries[0]).not.toBeDisabled();
    expect(retries[0]).toHaveAttribute("aria-disabled", "true");
    await user.click(retries[1]!);
    expect(getSaved).toHaveBeenCalledTimes(2);
    await act(async () => { reload.resolve(collection([])); });
    await ready();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: en.products.retrySavedAction })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save product: Candle" })).not.toBeDisabled();
    expect(screen.getByRole("button", { name: "Save product: Other" })).toHaveFocus();
  });

  it.each(["save", "remove"] as const)("keeps keyboard focus on the %s control during a failed request", async (action) => {
    const user = userEvent.setup();
    const write = deferred<{ product_id: string; saved: boolean }>();
    getSaved.mockResolvedValue(collection(action === "remove" ? ["candle"] : []));
    (action === "save" ? save : remove).mockReturnValueOnce(write.promise);
    render(app());
    await ready();
    const control = screen.getByRole("button", { name: action === "save" ? "Save product: Candle" : "Remove from saved products: Candle" });
    control.focus();
    await user.keyboard("{Enter}");
    expect(control).toHaveFocus();
    expect(control).toHaveAttribute("aria-disabled", "true");
    await user.keyboard("{Enter}");
    expect(action === "save" ? save : remove).toHaveBeenCalledOnce();
    await act(async () => { write.reject(new Error("offline")); });
    await waitFor(() => expect(control).toHaveAttribute("aria-disabled", "false"));
    expect(control).toHaveFocus();
    expect(screen.getByRole("alert")).toHaveTextContent(action === "save" ? en.products.saveFailed : en.products.removeSavedFailed);
  });

  it.each(["load", "save"] as const)("returns focused %s Retry to its save control after success", async (failure) => {
    const user = userEvent.setup();
    if (failure === "load") getSaved.mockRejectedValueOnce(new Error("offline"));
    else save.mockRejectedValueOnce(new Error("offline"));
    render(app());
    if (failure === "save") {
      await ready();
      await user.click(screen.getByRole("button", { name: "Save product: Candle" }));
    }
    const retry = await screen.findByRole("button", { name: en.products.retrySavedAction });
    const reload = deferred<SavedProductListResponse>();
    getSaved.mockReturnValueOnce(reload.promise);
    retry.focus();
    await user.keyboard("{Enter}");
    await act(async () => { reload.resolve(collection(failure === "save" ? ["candle"] : [])); });
    const control = screen.getByRole("button", { name: failure === "save" ? "Remove from saved products: Candle" : "Save product: Candle" });
    await waitFor(() => expect(control).toHaveFocus());
  });

  it("keeps Retry focus after another failure and does not steal focus after it moves elsewhere", async () => {
    const user = userEvent.setup();
    getSaved.mockRejectedValueOnce(new Error("offline"));
    render(app());
    const retry = await screen.findByRole("button", { name: en.products.retrySavedAction });
    getSaved.mockRejectedValueOnce(new Error("still offline"));
    retry.focus();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(retry).toHaveAttribute("aria-disabled", "false"));
    expect(retry).toHaveFocus();
    const reload = deferred<SavedProductListResponse>();
    getSaved.mockReturnValueOnce(reload.promise);
    await user.keyboard("{Enter}");
    const outside = screen.getByRole("button", { name: "Outside" });
    await user.click(outside);
    await act(async () => { reload.resolve(collection([])); });
    await ready();
    expect(outside).toHaveFocus();
  });
});
