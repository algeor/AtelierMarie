import React, { StrictMode } from "react";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChristmasEntrance } from "@/components/seasonal/ChristmasEntrance";
import { CHRISTMAS_SESSION_KEY } from "@/lib/christmas";

const config = vi.hoisted(() => ({ enabled: true }));
vi.mock("@/lib/christmas", () => ({
  get CHRISTMAS_ENABLED() { return config.enabled; },
  CHRISTMAS_SESSION_KEY: "atelier-marie:christmas-2026:entrance:v1",
}));

let reduced = false;
let motionChange: (() => void) | undefined;
let animations: Array<{ cancel: ReturnType<typeof vi.fn>; onfinish: (() => void) | null }>;
let animate: ReturnType<typeof vi.fn>;
let decode: ReturnType<typeof vi.fn>;
const phase = () => document.querySelector("[data-christmas-entrance]")?.getAttribute("data-phase");
const settle = async () => { await act(async () => { await Promise.resolve(); vi.advanceTimersByTime(601); }); };

beforeEach(() => {
  vi.useFakeTimers();
  config.enabled = true;
  reduced = false;
  motionChange = undefined;
  animations = [];
  sessionStorage.clear();
  vi.spyOn(document, "hidden", "get").mockReturnValue(false);
  vi.stubGlobal("matchMedia", vi.fn(() => ({
    get matches() { return reduced; },
    addEventListener: (_event: string, listener: () => void) => { motionChange = listener; },
    removeEventListener: vi.fn(),
  })));
  animate = vi.fn(() => {
    const animation = { cancel: vi.fn(), onfinish: null as (() => void) | null };
    animations.push(animation);
    return animation;
  });
  decode = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(HTMLImageElement.prototype, "decode", { configurable: true, value: decode });
  // jsdom does not provide Web Animations.
  Object.defineProperty(HTMLElement.prototype, "animate", { configurable: true, value: animate });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete (HTMLElement.prototype as Partial<HTMLElement>).animate;
  delete (HTMLImageElement.prototype as Partial<HTMLImageElement>).decode;
  vi.useRealTimers();
});

describe("Christmas entrance", () => {
  it("plays once in StrictMode and shares the claim across remounts/locales", async () => {
    const first = render(<StrictMode><ChristmasEntrance /></StrictMode>);
    await settle();
    expect(animate).toHaveBeenCalledTimes(1);
    expect(phase()).toBe("flying");
    expect(sessionStorage.getItem(CHRISTMAS_SESSION_KEY)).toBe("played");
    first.unmount();
    render(<ChristmasEntrance />);
    await settle();
    expect(animate).toHaveBeenCalledTimes(1);
  });

  it("waits for image decode before claiming the session", async () => {
    let resolve!: () => void;
    decode.mockImplementation(() => new Promise<void>((done) => { resolve = done; }));
    render(<ChristmasEntrance />);
    await settle();
    expect(sessionStorage.getItem(CHRISTMAS_SESSION_KEY)).toBeNull();
    expect(animate).not.toHaveBeenCalled();
    await act(async () => { resolve(); await Promise.resolve(); });
    await settle();
    expect(animate).toHaveBeenCalledTimes(1);
  });

  it("turns the flight into a star and clears both animations after completion", async () => {
    render(<ChristmasEntrance />);
    await settle();
    act(() => animations[0]!.onfinish?.());
    expect(phase()).toBe("star");
    expect(animate).toHaveBeenCalledTimes(2);
    act(() => animations[1]!.onfinish?.());
    expect(phase()).toBe("finished");
    expect(animations.every((animation) => animation.cancel.mock.calls.length === 1)).toBe(true);
  });

  it("does not start or claim a session when reduced motion is already enabled", async () => {
    reduced = true;
    render(<ChristmasEntrance />);
    await settle();
    expect(decode).not.toHaveBeenCalled();
    expect(animate).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(CHRISTMAS_SESSION_KEY)).toBeNull();
  });

  it.each(["read", "write"])("skips safely when session storage %s fails", async (operation) => {
    vi.stubGlobal("sessionStorage", {
      getItem: () => { if (operation === "read") throw new Error("blocked"); return null; },
      setItem: () => { throw new Error("blocked"); },
    });
    render(<ChristmasEntrance />);
    await settle();
    expect(animate).not.toHaveBeenCalled();
  });

  it("does not render the decoration when the costume is disabled", async () => {
    config.enabled = false;
    render(<ChristmasEntrance />);
    await settle();
    expect(phase()).toBeUndefined();
    expect(animate).not.toHaveBeenCalled();
  });

  it("skips a failed asset without claiming the session", async () => {
    decode.mockRejectedValue(new Error("missing image"));
    render(<ChristmasEntrance />);
    await settle();
    expect(animate).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(CHRISTMAS_SESSION_KEY)).toBeNull();
  });

  it.each(["resize", "visibility", "motion", "scroll"])("stops on %s without replaying", async (reason) => {
    render(<ChristmasEntrance />);
    await settle();
    act(() => {
      if (reason === "resize") window.dispatchEvent(new Event("resize"));
      if (reason === "visibility") {
        vi.spyOn(document, "hidden", "get").mockReturnValue(true);
        document.dispatchEvent(new Event("visibilitychange"));
      }
      if (reason === "motion") { reduced = true; motionChange?.(); }
      if (reason === "scroll") {
        vi.spyOn(window, "scrollY", "get").mockReturnValue(1000);
        window.dispatchEvent(new Event("scroll"));
      }
    });
    expect(phase()).toBe("finished");
    expect(animations[0]!.cancel).toHaveBeenCalledOnce();
    await settle();
    expect(animate).toHaveBeenCalledOnce();
  });

  it("does not start after unmount during the settling delay", async () => {
    const view = render(<ChristmasEntrance />);
    await act(async () => { await Promise.resolve(); });
    view.unmount();
    await settle();
    expect(animate).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(CHRISTMAS_SESSION_KEY)).toBeNull();
  });
});
