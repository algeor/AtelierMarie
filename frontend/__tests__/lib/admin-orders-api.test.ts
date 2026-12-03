import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("admin order query contract", () => {
  beforeEach(() => { vi.resetModules(); vi.stubEnv("NEXT_PUBLIC_USE_MOCK_API", "false"); });

  it("combines global search and date bounds with existing pagination and filters", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ items: [], total: 0, page: 2, limit: 100 })));
    vi.stubGlobal("fetch", fetchMock);
    const { getAdminOrders } = await import("@/lib/api");
    await getAdminOrders(2, 100, "pending", "paid", "card", "unresolved_exception", "period-1", {
      search: "  София 10%_  ", createdFrom: "2026-12-02T22:00:00Z", createdBefore: "2026-12-03T22:00:00Z",
    });
    const url = new URL(fetchMock.mock.calls[0]![0]);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      page: "2", limit: "100", status: "pending", payment_status: "paid", payment_method: "card",
      accounting_filter: "unresolved_exception", finance_period_id: "period-1", search: "София 10%_",
      created_from: "2026-12-02T22:00:00Z", created_before: "2026-12-03T22:00:00Z",
    });
  });

  it("keeps the old call compatible and omits blank search", async () => {
    const fetchMock = vi.fn().mockImplementation(() => Promise.resolve(new Response(JSON.stringify({ items: [], total: 0, page: 1, limit: 20 }))));
    vi.stubGlobal("fetch", fetchMock);
    const { getAdminOrders } = await import("@/lib/api");
    await getAdminOrders();
    await getAdminOrders(1, 20, undefined, undefined, undefined, undefined, undefined, { search: "  " });
    for (const [url] of fetchMock.mock.calls) expect(new URL(url).search).toBe("?page=1&limit=20");
  });
});

describe("mock admin order query parity", () => {
  beforeEach(() => { vi.resetModules(); vi.stubEnv("NEXT_PUBLIC_USE_MOCK_API", "true"); });

  it("searches before paging, including delivery fields and case-insensitive Bulgarian", async () => {
    const { getAdminOrders } = await import("@/lib/api");
    const all = await getAdminOrders(1, 100);
    const older = all.items.at(-1)!;
    const search = await getAdminOrders(1, 1, undefined, undefined, undefined, undefined, undefined, { search: older.customer_email });
    expect(search.items.map((order) => order.id)).toContain(older.id);
    const sofia = await getAdminOrders(1, 1, undefined, undefined, undefined, undefined, undefined, { search: "  СОФИЯ  " });
    expect(sofia.total).toBeGreaterThan(0);
    expect(sofia.items).toHaveLength(1);
    const wildcard = await getAdminOrders(1, 100, undefined, undefined, undefined, undefined, undefined, { search: "%_" });
    expect(wildcard.total).toBe(0);
  });

  it("uses inclusive lower and exclusive upper date bounds with matching totals", async () => {
    const { getAdminOrders } = await import("@/lib/api");
    const all = await getAdminOrders(1, 100);
    const boundary = all.items[1]!.created_at;
    const after = await getAdminOrders(1, 100, undefined, undefined, undefined, undefined, undefined, { createdFrom: boundary });
    const before = await getAdminOrders(1, 100, undefined, undefined, undefined, undefined, undefined, { createdBefore: boundary });
    expect(after.items.some((order) => order.created_at === boundary)).toBe(true);
    expect(before.items.every((order) => Date.parse(order.created_at) < Date.parse(boundary))).toBe(true);
    expect(after.total + before.total).toBe(all.total);
  });
});
