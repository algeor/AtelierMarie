import React, { useRef, useState } from "react";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "../../test-utils";
import { ImageCropEditor } from "@/components/admin/ImageCropEditor";
import { getCroppedImg } from "@/lib/cropImage";

type Area = { x: number; y: number; width: number; height: number };
const crop = vi.hoisted(() => ({ complete: undefined as undefined | ((area: Area, pixels: Area) => void) }));
vi.mock("react-easy-crop", () => ({
  default: ({ onCropComplete }: { onCropComplete: typeof crop.complete }) => {
    crop.complete = onCropComplete;
    return <div data-testid="crop-surface" />;
  },
}));
vi.mock("@/lib/cropImage", () => ({ getCroppedImg: vi.fn() }));
const file = new File(["image"], "original.png", { type: "image/png" });
const framed = new File(["framed"], "original.jpg", { type: "image/jpeg" });

function Harness({ onConfirm = vi.fn(), explicitTarget = true }: { onConfirm?: (file: File) => void; explicitTarget?: boolean }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return <>
    <button ref={trigger} onClick={() => setOpen(true)}>Choose image</button>
    {open ? <ImageCropEditor file={file} returnFocusRef={explicitTarget ? trigger : undefined} onCancel={() => setOpen(false)} onConfirm={(value) => { onConfirm(value); setOpen(false); }} /> : null}
  </>;
}

function coordinatesReady() {
  act(() => crop.complete?.({ x: 0, y: 0, width: 100, height: 100 }, { x: 0, y: 0, width: 100, height: 100 }));
}

describe("ImageCropEditor", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    crop.complete = undefined;
    document.body.style.overflow = "";
    vi.mocked(getCroppedImg).mockResolvedValue(framed);
  });

  it("focuses enabled Cancel before crop coordinates exist and restores trigger and scroll state on Escape", async () => {
    document.body.style.overflow = "clip";
    const onConfirm = vi.fn();
    const user = userEvent.setup();
    renderWithIntl(<Harness onConfirm={onConfirm} />);
    await user.click(screen.getByRole("button", { name: "Choose image" }));
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
    expect(screen.getByRole("button", { name: "Use image" })).toBeDisabled();
    expect(document.body.style.overflow).toBe("hidden");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Choose image" })).toHaveFocus();
    expect(document.body.style.overflow).toBe("clip");
    expect(getCroppedImg).not.toHaveBeenCalled();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("traps Tab in both directions before and after coordinates arrive", async () => {
    const user = userEvent.setup();
    renderWithIntl(<Harness />);
    await user.click(screen.getByRole("button", { name: "Choose image" }));
    await user.tab();
    expect(screen.getByRole("slider", { name: "Zoom" })).toHaveFocus();
    await user.tab({ shift: true });
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
    coordinatesReady();
    await user.tab();
    expect(screen.getByRole("button", { name: "Use image" })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("slider", { name: "Zoom" })).toHaveFocus();
    await user.tab({ shift: true });
    expect(screen.getByRole("button", { name: "Use image" })).toHaveFocus();
  });

  it("restores the previous trigger when an existing caller supplies no focus ref", async () => {
    const user = userEvent.setup();
    renderWithIntl(<Harness explicitTarget={false} />);
    await user.click(screen.getByRole("button", { name: "Choose image" }));
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("button", { name: "Choose image" })).toHaveFocus();
  });

  it("retains the dialog on crop failure and permits a successful retry", async () => {
    vi.mocked(getCroppedImg).mockRejectedValueOnce(new Error("Canvas failed"));
    const onConfirm = vi.fn();
    const user = userEvent.setup();
    renderWithIntl(<Harness onConfirm={onConfirm} />);
    await user.click(screen.getByRole("button", { name: "Choose image" }));
    coordinatesReady();
    await user.click(screen.getByRole("button", { name: "Use image" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not prepare this image");
    expect(onConfirm).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Use image" }));
    await waitFor(() => expect(onConfirm).toHaveBeenCalledExactlyOnceWith(framed));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("does not confirm a crop that finishes after cancellation", async () => {
    let finish!: (file: File) => void;
    vi.mocked(getCroppedImg).mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    const onConfirm = vi.fn();
    const user = userEvent.setup();
    renderWithIntl(<Harness onConfirm={onConfirm} />);
    await user.click(screen.getByRole("button", { name: "Choose image" }));
    coordinatesReady();
    fireEvent.click(screen.getByRole("button", { name: "Use image" }));
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await act(async () => finish(framed));
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("cleans up the object URL and uses Bulgarian controls", async () => {
    const revoke = vi.spyOn(URL, "revokeObjectURL");
    const user = userEvent.setup();
    renderWithIntl(<Harness />, { locale: "bg" });
    await user.click(screen.getByRole("button", { name: "Choose image" }));
    expect(screen.getByRole("button", { name: /отказ|отмяна/i })).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(revoke).toHaveBeenCalled();
  });
});
