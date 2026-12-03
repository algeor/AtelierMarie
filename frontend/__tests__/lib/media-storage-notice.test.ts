import { afterEach, describe, expect, it, vi } from "vitest";
import { MEDIA_STORAGE_WARNING_EVENT } from "@/lib/media-storage-notice";

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.resetModules(); });

describe("media warning transport", () => {
  it("keeps a successful upload successful and publishes its fallback notice", async () => {
    const warning = { operation_id: "image:owner:id", code: "r2_upload_failed", notification_status: "queued" };
    const saved = { image_url: "/static/products/image.webp" };
    const dispatch = vi.spyOn(window, "dispatchEvent");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, status: 201, headers: new Headers({ "X-Media-Storage-Warning": JSON.stringify(warning) }), json: async () => saved }));
    const { postForm } = await import("@/lib/api-client");
    expect(await postForm("/v1/admin/products/owner/images", new FormData())).toEqual(saved);
    const event = dispatch.mock.calls[0]![0] as CustomEvent;
    expect(event.type).toBe(MEDIA_STORAGE_WARNING_EVENT);
    expect(event.detail).toEqual(warning);
  });

  it.each(["broken-json", JSON.stringify({ operation_id: "id", code: "unknown", notification_status: "queued" })])("ignores malformed optional warnings without failing a save", async (header) => {
    const dispatch = vi.spyOn(window, "dispatchEvent");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, status: 201, headers: new Headers({ "X-Media-Storage-Warning": header }), json: async () => ({ saved: true }) }));
    const { postForm } = await import("@/lib/api-client");
    expect(await postForm("/upload", new FormData())).toEqual({ saved: true });
    expect(dispatch).not.toHaveBeenCalled();
  });

  it.each(["https://api.example.com", "https://api.example.com/static"])("resolves local fallback and absolute cloud URLs with local origin %s", async (base) => {
    vi.stubEnv("NEXT_PUBLIC_MEDIA_URL", base);
    vi.resetModules();
    const { resolveMediaUrl } = await import("@/lib/media");
    expect(resolveMediaUrl("/static/products/image.webp")).toBe("https://api.example.com/static/products/image.webp");
    expect(resolveMediaUrl("https://r2.example.com/products/image.webp")).toBe("https://r2.example.com/products/image.webp");
  });
});
