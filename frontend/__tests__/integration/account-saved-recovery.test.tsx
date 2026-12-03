import React from "react";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider, useLocale } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AccountPage from "@/app/[locale]/account/page";
import { ProductCard } from "@/components/products/ProductCard";
import { SaveProductButton } from "@/components/products/SaveProductButton";
import { SavedProductFeedback } from "@/components/products/SavedProductFeedback";
import { SavedProductsProvider, useSavedProducts } from "@/contexts/SavedProductsContext";
import { getSavedProducts, saveProduct, unsaveProduct } from "@/lib/api";
import type { ProductResponse, SavedProductListResponse, UserResponse } from "@/lib/types";
import en from "@/messages/en.json";
import bg from "@/messages/bg.json";

const auth = vi.hoisted(() => ({
  user: { id: "customer", name: "Marie", email: "marie@example.com", avatar_url: null, is_admin: false } as UserResponse | null,
  isAuthenticated: true, isLoading: false, login: vi.fn(),
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth }));
vi.mock("@/contexts/CartContext", () => ({ useCart: () => ({ addToCart: vi.fn(), openDrawer: vi.fn() }) }));
vi.mock("@/lib/analytics", () => ({ trackAnalytics: vi.fn() }));
vi.mock("@/lib/api", () => ({ getSavedProducts: vi.fn(), saveProduct: vi.fn(), unsaveProduct: vi.fn() }));
vi.mock("@/i18n/navigation", () => ({
  Link: ({ href, children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => {
    const locale = useLocale();
    return <a href={`/${locale}${href}`} {...props}>{children}</a>;
  },
}));

const getSaved = vi.mocked(getSavedProducts);
const save = vi.mocked(saveProduct);
const remove = vi.mocked(unsaveProduct);
let serverIds: string[];
let saved: ReturnType<typeof useSavedProducts>;
const product = (id: string): ProductResponse => ({
  id, name: id, description: null, safety_warnings: null, care_instructions: null, materials: null, days_to_craft: null,
  price_cents: 1000, effective_price_cents: 1000, discount_percent: null, discount_active: false,
  category: null, category_name: null, product_type: "candles", product_type_name: "Candles", labels: [], images: [],
  primary_image_url: null, primary_thumbnail_url: null, stock: 2, can_order: true, available_now: true,
  availability_status: "in_stock", ships_when_complete: true, is_active: true, is_featured: false,
  created_at: "2026-01-01", updated_at: "2026-01-01",
});
function collection(): SavedProductListResponse {
  return { products: serverIds.map(product), product_ids: [...serverIds], page: 1, limit: 100, total: serverIds.length };
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function Probe() { saved = useSavedProducts(); return null; }
function app(children: React.ReactNode, locale: "en" | "bg" = "en") {
  return <NextIntlClientProvider locale={locale} messages={locale === "bg" ? bg : en}>
    <SavedProductsProvider><Probe />{children}<button type="button">Outside</button></SavedProductsProvider>
  </NextIntlClientProvider>;
}
function listing(ids = ["one"]) {
  return <main>{ids.map((id) => <div key={id} data-testid={`card-${id}`}><ProductCard product={product(id)} /></div>)}</main>;
}
function detail() {
  return <main><h1>one</h1><SaveProductButton productId="one" productName="one" variant="inline" /><SavedProductFeedback productId="one" /></main>;
}
async function ready() { await waitFor(() => expect(saved.isReady).toBe(true)); }

describe("saved-product integration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getSaved.mockReset();
    save.mockReset();
    remove.mockReset();
    serverIds = [];
    auth.user = { id: "customer", name: "Marie", email: "marie@example.com", avatar_url: null, is_admin: false };
    auth.isAuthenticated = true;
    auth.isLoading = false;
    getSaved.mockImplementation(async () => collection());
    save.mockImplementation(async (id) => { serverIds = [...new Set([...serverIds, id])]; return { product_id: id, saved: true }; });
    remove.mockImplementation(async (id) => { serverIds = serverIds.filter((value) => value !== id); return { product_id: id, saved: false }; });
  });

  it.each([
    { ids: ["one", "two", "three"], removed: "two", destination: "three" },
    { ids: ["one", "two"], removed: "two", destination: "one" },
    { ids: ["one"], removed: "one", destination: null },
  ])("moves settled removal focus from $removed to $destination using real cards", async ({ ids, removed, destination }) => {
    serverIds = ids;
    const pending = deferred<{ product_id: string; saved: boolean }>();
    remove.mockReturnValueOnce(pending.promise);
    const user = userEvent.setup();
    render(app(<AccountPage />));
    await ready();
    const control = screen.getByRole("button", { name: `Remove from saved products: ${removed}` });
    control.focus();
    await user.keyboard("{Enter}");
    expect(control).toBeInTheDocument();
    expect(control).toHaveFocus();
    serverIds = ids.filter((id) => id !== removed);
    await act(async () => { pending.resolve({ product_id: removed, saved: false }); });
    await waitFor(() => expect(control).not.toBeInTheDocument());
    const target = destination
      ? document.querySelector(`a[href="/en/products/${destination}"]`)
      : screen.getByRole("heading", { name: "Saved Products" });
    expect(target).toHaveFocus();
    expect(screen.getByRole("status")).toHaveTextContent(en.products.removedSavedConfirmed);
  });

  it("does not steal focus when the customer leaves a card before removal settles", async () => {
    serverIds = ["one", "two"];
    const pending = deferred<{ product_id: string; saved: boolean }>();
    remove.mockReturnValueOnce(pending.promise);
    const user = userEvent.setup();
    render(app(<AccountPage />));
    await ready();
    const control = screen.getByRole("button", { name: "Remove from saved products: one" });
    control.focus();
    await user.keyboard("{Enter}");
    const outside = screen.getByRole("button", { name: "Outside" });
    outside.focus();
    serverIds = ["two"];
    await act(async () => { pending.resolve({ product_id: "one", saved: false }); });
    await waitFor(() => expect(control).not.toBeInTheDocument());
    expect(outside).toHaveFocus();
  });

  it("moves focus to the saved heading after Retry removes the only real account card", async () => {
    serverIds = ["one"];
    remove.mockRejectedValueOnce(new Error("offline"));
    const user = userEvent.setup();
    render(app(<AccountPage />));
    await ready();
    const control = screen.getByRole("button", { name: "Remove from saved products: one" });
    control.focus();
    await user.keyboard("{Enter}");
    expect(control).toHaveFocus();
    const retry = await screen.findByRole("button", { name: "Try again" });
    retry.focus();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(retry).not.toBeInTheDocument());
    expect(screen.getByRole("heading", { name: "Saved Products" })).toHaveFocus();
    expect(screen.getByRole("status")).toHaveTextContent(en.products.removedSavedConfirmed);
    expect(remove).toHaveBeenCalledTimes(2);
  });

  it.each(["save", "remove"] as const)("preserves keyboard focus through failed %s and successful Retry", async (action) => {
    if (action === "remove") serverIds = ["one"];
    const failed = deferred<{ product_id: string; saved: boolean }>();
    const retry = deferred<{ product_id: string; saved: boolean }>();
    const write = action === "save" ? save : remove;
    write.mockReturnValueOnce(failed.promise).mockReturnValueOnce(retry.promise);
    const user = userEvent.setup();
    render(app(listing()));
    await ready();
    const control = screen.getByRole("button", { name: action === "save" ? "Save product: one" : "Remove from saved products: one" });
    control.focus();
    await user.keyboard("{Enter}");
    expect(control).not.toBeDisabled();
    expect(control).toHaveAttribute("aria-disabled", "true");
    expect(control).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(write).toHaveBeenCalledTimes(1);
    await act(async () => { failed.reject(new Error("offline")); });
    expect(control).toHaveFocus();
    expect(screen.getByRole("alert")).toHaveTextContent(action === "save" ? en.products.saveFailed : en.products.removeSavedFailed);
    const retryControl = screen.getByRole("button", { name: "Try again" });
    retryControl.focus();
    await user.keyboard("{Enter}");
    expect(retryControl).not.toBeDisabled();
    expect(retryControl).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(write).toHaveBeenCalledTimes(2);
    serverIds = action === "save" ? ["one"] : [];
    await act(async () => { retry.resolve({ product_id: "one", saved: action === "save" }); });
    await waitFor(() => expect(retryControl).not.toBeInTheDocument());
    expect(control).toHaveFocus();
    expect(control).toHaveAttribute("aria-pressed", String(action === "save"));
  });

  it("keeps focus elsewhere when a successful Retry disappears", async () => {
    const retry = deferred<{ product_id: string; saved: boolean }>();
    save.mockRejectedValueOnce(new Error("offline")).mockReturnValueOnce(retry.promise);
    const user = userEvent.setup();
    render(app(detail()));
    await ready();
    const control = screen.getByRole("button", { name: "Save product: one" });
    control.focus();
    await user.keyboard("{Enter}");
    const retryControl = await screen.findByRole("button", { name: "Try again" });
    retryControl.focus();
    await user.keyboard("{Enter}");
    const outside = screen.getByRole("button", { name: "Outside" });
    outside.focus();
    serverIds = ["one"];
    await act(async () => { retry.resolve({ product_id: "one", saved: true }); });
    await waitFor(() => expect(retryControl).not.toBeInTheDocument());
    expect(outside).toHaveFocus();
  });

  it.each([false, true])("preserves account collection Retry focus with outside movement=%s", async (moveOutside) => {
    getSaved.mockRejectedValueOnce(new Error("offline"));
    const user = userEvent.setup();
    render(app(<AccountPage />));
    await waitFor(() => expect(saved.loadError).toBe(en.auth.savedProductsLoadFailed));
    const retry = within(screen.getByRole("main")).getByRole("button", { name: "Try again" });
    const read = deferred<SavedProductListResponse>();
    getSaved.mockReturnValueOnce(read.promise);
    retry.focus();
    await user.keyboard("{Enter}");
    expect(retry).toHaveFocus();
    expect(retry).toHaveAttribute("aria-disabled", "true");
    const outside = screen.getByRole("button", { name: "Outside" });
    if (moveOutside) await user.click(outside);
    await act(async () => { read.resolve(collection()); });
    await waitFor(() => expect(retry).not.toBeInTheDocument());
    await waitFor(() => expect(moveOutside ? outside : screen.getByRole("heading", { name: "Saved Products" })).toHaveFocus());
  });

  it.each(["listing", "detail"] as const)("recovers an initial collection failure beside %s controls", async (shape) => {
    const recovery = deferred<SavedProductListResponse>();
    getSaved.mockRejectedValueOnce(new Error("offline")).mockReturnValueOnce(recovery.promise);
    const user = userEvent.setup();
    render(app(shape === "listing" ? listing(["one", "two"]) : detail()));
    await waitFor(() => expect(saved.loadError).toBe(en.auth.savedProductsLoadFailed));
    const scope = shape === "listing" ? within(screen.getByTestId("card-one")) : within(screen.getByRole("main"));
    const control = scope.getByRole("button", { name: "Save product: one" });
    expect(control).toBeDisabled();
    const retry = scope.getByRole("button", { name: "Try again" });
    expect(scope.getByText(en.auth.savedProductsLoadFailed)).toBeInTheDocument();
    const liveErrors = Array.from(document.querySelectorAll('[role="alert"], [aria-live]')).filter((node) => node.textContent?.includes(en.auth.savedProductsLoadFailed));
    expect(liveErrors).toHaveLength(1);
    retry.focus();
    await user.keyboard("{Enter}");
    expect(retry).toHaveFocus();
    expect(retry).not.toBeDisabled();
    await user.keyboard("{Enter}");
    expect(getSaved).toHaveBeenCalledTimes(2);
    await act(async () => { recovery.resolve(collection()); });
    await waitFor(() => expect(control).not.toBeDisabled());
    expect(control).toHaveFocus();
    expect(retry).not.toBeInTheDocument();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(save).toHaveBeenCalledOnce());
    expect(save).toHaveBeenCalledWith("one");
  });

  it.each(["logout", "locale"] as const)("ignores an old pending write after %s changes", async (change) => {
    const pending = deferred<{ product_id: string; saved: boolean }>();
    save.mockReturnValueOnce(pending.promise);
    const user = userEvent.setup();
    const view = render(app(listing()));
    await ready();
    const control = screen.getByRole("button", { name: "Save product: one" });
    control.focus();
    await user.keyboard("{Enter}");
    if (change === "logout") { auth.user = null; auth.isAuthenticated = false; }
    view.rerender(app(listing(), change === "locale" ? "bg" : "en"));
    await ready();
    await act(async () => { pending.resolve({ product_id: "one", saved: true }); });
    expect(saved.savedProductIds.size).toBe(0);
    expect(saved.pendingProductIds.size).toBe(0);
    expect(screen.getByRole("status").textContent).toBe("");
  });

  it("keeps both successful concurrent saves and their card controls consistent", async () => {
    const first = deferred<{ product_id: string; saved: boolean }>();
    const second = deferred<{ product_id: string; saved: boolean }>();
    save.mockImplementation((id) => id === "one" ? first.promise : second.promise);
    const user = userEvent.setup();
    render(app(listing(["one", "two"])));
    await ready();
    const one = screen.getByRole("button", { name: "Save product: one" });
    const two = screen.getByRole("button", { name: "Save product: two" });
    one.focus();
    await user.keyboard("{Enter}");
    two.focus();
    await user.keyboard("{Enter}");
    serverIds = ["two"];
    await act(async () => { second.resolve({ product_id: "two", saved: true }); });
    expect(one).toHaveAttribute("aria-pressed", "true");
    expect(two).toHaveAttribute("aria-pressed", "true");
    serverIds = ["one", "two"];
    await act(async () => { first.resolve({ product_id: "one", saved: true }); });
    await waitFor(() => expect(saved.pendingProductIds.size).toBe(0));
    expect([...saved.savedProductIds].sort()).toEqual(["one", "two"]);
    expect(saved.savedProducts.map((item) => item.id)).toEqual(["one", "two"]);
  });
});
