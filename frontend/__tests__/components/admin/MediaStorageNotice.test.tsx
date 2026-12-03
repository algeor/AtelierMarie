import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import messages from "@/messages/en.json";
import { MediaStorageNotice } from "@/components/admin/MediaStorageNotice";
import { MEDIA_STORAGE_WARNING_EVENT, type MediaStorageWarning } from "@/lib/media-storage-notice";

vi.mock("next-intl", () => ({
  useTranslations: () => (key: keyof typeof messages.admin.storageNotifications) => messages.admin.storageNotifications[key],
}));

function receive(warning: MediaStorageWarning) {
  act(() => { window.dispatchEvent(new CustomEvent(MEDIA_STORAGE_WARNING_EVENT, { detail: warning })); });
}

const warning: MediaStorageWarning = { operation_id: "image:owner:first", code: "r2_upload_failed", notification_status: "queued" };

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("MediaStorageNotice", () => {
  it("announces a local save, survives page content changes, and dismisses by keyboard", async () => {
    vi.stubGlobal("fetch", vi.fn());
    const user = userEvent.setup();
    const view = render(<><MediaStorageNotice /><div>New product</div></>);
    receive(warning);
    expect(screen.getByRole("status")).toHaveTextContent(messages.admin.storageNotifications.localSaved);
    expect(screen.getByRole("status")).toHaveTextContent(messages.admin.storageNotifications.queued);
    view.rerender(<><MediaStorageNotice /><div>Edit product</div></>);
    expect(screen.getByRole("status")).toBeInTheDocument();
    await user.tab();
    expect(screen.getByRole("button", { name: messages.admin.storageNotifications.dismiss })).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
    receive(warning);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    receive({ ...warning, operation_id: "video:owner:second" });
    expect(screen.getByRole("status")).toBeInTheDocument();
  });

  it("does not promise an email when the recipient is unconfigured", () => {
    render(<MediaStorageNotice />);
    receive({ ...warning, notification_status: "unconfigured" });
    expect(screen.getByRole("status")).toHaveTextContent(messages.admin.storageNotifications.unconfigured);
    expect(screen.getByRole("status")).not.toHaveTextContent(messages.admin.storageNotifications.queued);
  });

  it("reports a complete save failure as an alert", () => {
    render(<MediaStorageNotice />);
    receive({ ...warning, code: "r2_and_local_save_failed" });
    expect(screen.getByRole("alert")).toHaveTextContent(messages.admin.storageNotifications.saveFailed);
    expect(screen.getByRole("alert")).not.toHaveTextContent(messages.admin.storageNotifications.localSaved);
  });
});
