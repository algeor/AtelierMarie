export const MEDIA_STORAGE_WARNING_EVENT = "media-storage-warning";

export type MediaStorageWarning = {
  operation_id: string;
  code: "r2_unconfigured" | "r2_upload_failed" | "media_saved_locally" | "r2_and_local_save_failed";
  notification_status: "queued" | "sent" | "unconfigured" | "failed" | "unavailable";
};

export function isMediaStorageWarning(value: unknown): value is MediaStorageWarning {
  if (!value || typeof value !== "object") return false;
  const warning = value as Record<string, unknown>;
  return typeof warning.operation_id === "string" && warning.operation_id.length > 0
    && ["r2_unconfigured", "r2_upload_failed", "media_saved_locally", "r2_and_local_save_failed"].includes(String(warning.code))
    && ["queued", "sent", "unconfigured", "failed", "unavailable"].includes(String(warning.notification_status));
}

export function notifyMediaStorageWarning(header: string | null): void {
  if (!header || typeof window === "undefined") return;
  try {
    const warning: unknown = JSON.parse(header);
    if (isMediaStorageWarning(warning)) {
      window.dispatchEvent(new CustomEvent(MEDIA_STORAGE_WARNING_EVENT, { detail: warning }));
    }
  } catch {
    // An invalid optional notice must not turn a saved upload into a failed request.
  }
}
