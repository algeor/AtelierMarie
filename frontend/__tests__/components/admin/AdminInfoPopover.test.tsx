import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AdminInfoPopover } from "@/components/admin/AdminInfoPopover";
import { renderWithIntl } from "../../test-utils";

afterEach(() => {
  vi.useRealTimers();
});

async function waitForHoverDismissal() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 150));
  });
}

describe("AdminInfoPopover", () => {
  it("opens on click and closes with the close button", async () => {
    const user = userEvent.setup();
    renderWithIntl(<AdminInfoPopover content="This explains the field." />);

    await user.click(screen.getByRole("button", { name: "More information" }));
    const dialog = screen.getByRole("dialog", { name: "More information" });
    expect(dialog).toHaveTextContent("This explains the field.");

    await user.click(within(dialog).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog", { name: "More information" })).not.toBeInTheDocument();
  });

  it("opens on hover and keyboard focus", async () => {
    const user = userEvent.setup();
    renderWithIntl(<AdminInfoPopover content="Hover or focus help." />);

    const trigger = screen.getByRole("button", { name: "More information" });
    act(() => {
      fireEvent.mouseEnter(trigger.parentElement as HTMLElement);
    });
    expect(screen.getByRole("dialog", { name: "More information" })).toHaveTextContent("Hover or focus help.");

    await user.click(within(screen.getByRole("dialog", { name: "More information" })).getByRole("button", { name: "Close" }));
    act(() => {
      fireEvent.blur(trigger);
      fireEvent.focus(trigger);
    });
    expect(screen.getByRole("dialog", { name: "More information" })).toHaveTextContent("Hover or focus help.");
  });

  it("closes on outside click and Escape", async () => {
    const user = userEvent.setup();
    renderWithIntl(
      <div>
        <AdminInfoPopover content="Extra help." />
        <button type="button">Outside</button>
      </div>
    );

    const trigger = screen.getByRole("button", { name: "More information" });
    await user.click(trigger);
    expect(screen.getByRole("dialog", { name: "More information" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Outside" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "More information" })).not.toBeInTheDocument();
    });

    await user.click(trigger);
    await user.keyboard("{Escape}");
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "More information" })).not.toBeInTheDocument();
    });
  });

  it("closes after a mouse click and departure even when the icon retains focus", async () => {
    const user = userEvent.setup();
    renderWithIntl(<AdminInfoPopover content="Desktop hover close." />);

    const trigger = screen.getByRole("button", { name: "More information" });
    await user.click(trigger);
    expect(trigger).toHaveFocus();
    expect(screen.getByRole("dialog", { name: "More information" })).toBeInTheDocument();

    await user.unhover(trigger);
    await waitForHoverDismissal();

    expect(screen.queryByRole("dialog", { name: "More information" })).not.toBeInTheDocument();
  });

  it("keeps the popup open when the mouse moves into it, then closes on departure", () => {
    vi.useFakeTimers();
    renderWithIntl(<AdminInfoPopover content="Readable hover help." />);
    const trigger = screen.getByRole("button", { name: "More information" });
    fireEvent.mouseEnter(trigger.parentElement as HTMLElement);
    const dialog = screen.getByRole("dialog");
    fireEvent.mouseLeave(trigger.parentElement as HTMLElement);
    act(() => { vi.advanceTimersByTime(60); });
    fireEvent.mouseEnter(dialog);
    act(() => { vi.advanceTimersByTime(130); });
    expect(dialog).toBeInTheDocument();
    fireEvent.mouseLeave(dialog);
    act(() => { vi.advanceTimersByTime(130); });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("keeps keyboard-focused help open when the mouse leaves", async () => {
    const user = userEvent.setup();
    renderWithIntl(<AdminInfoPopover content="Keyboard help." />);
    const trigger = screen.getByRole("button", { name: "More information" });
    await user.tab();
    expect(trigger).toHaveFocus();
    await user.hover(trigger);
    await user.unhover(trigger);
    await waitForHoverDismissal();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await user.tab();
    const close = screen.getByRole("button", { name: "Close" });
    expect(close).toHaveFocus();
    await user.hover(close);
    await user.unhover(close);
    await waitForHoverDismissal();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it("keeps touch-opened help available until explicit dismissal", async () => {
    const user = userEvent.setup();
    renderWithIntl(<AdminInfoPopover content="Touch help." />);
    const trigger = screen.getByRole("button", { name: "More information" });
    await user.pointer([{ keys: "[TouchA>]", target: trigger }, { keys: "[/TouchA]" }]);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.mouseLeave(trigger.parentElement as HTMLElement);
    await waitForHoverDismissal();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    const close = screen.getByRole("button", { name: "Close" });
    await user.pointer([{ keys: "[TouchA>]", target: close }, { keys: "[/TouchA]" }]);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});


it("names the field and returns focus without reopening on keyboard dismissal", async () => {
  const user = userEvent.setup();
  renderWithIntl(<AdminInfoPopover content="Code help" fieldLabel="Product code" />);
  const trigger = screen.getByRole("button", { name: "More information about Product code" });
  await user.click(trigger);
  await user.tab();
  expect(screen.getByRole("button", { name: "Close" })).toHaveFocus();
  await user.keyboard("{Escape}");
  expect(trigger).toHaveFocus();
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  await user.click(trigger);
  await user.click(screen.getByRole("button", { name: "Close" }));
  expect(trigger).toHaveFocus();
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});
