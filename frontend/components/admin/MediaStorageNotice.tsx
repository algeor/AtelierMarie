"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import {
  isMediaStorageWarning,
  MEDIA_STORAGE_WARNING_EVENT,
  type MediaStorageWarning,
} from "@/lib/media-storage-notice";

export function MediaStorageNotice() {
  const t = useTranslations("admin.storageNotifications");
  const [warnings, setWarnings] = useState<MediaStorageWarning[]>([]);
  const seen = useRef(new Set<string>());

  useEffect(() => {
    function receive(event: Event) {
      const warning: unknown = (event as CustomEvent<unknown>).detail;
      if (!isMediaStorageWarning(warning) || seen.current.has(warning.operation_id)) return;
      seen.current.add(warning.operation_id);
      setWarnings((current) => [...current, warning]);
    }
    window.addEventListener(MEDIA_STORAGE_WARNING_EVENT, receive);
    return () => window.removeEventListener(MEDIA_STORAGE_WARNING_EVENT, receive);
  }, []);

  const warning = warnings[0];
  if (!warning) return null;
  const failedSave = warning.code === "r2_and_local_save_failed";
  const message = failedSave ? t("saveFailed")
    : warning.code === "media_saved_locally" ? t("localSavedUnknown") : t("localSaved");

  return (
    <div className="fixed bottom-5 left-4 right-4 z-[85] sm:left-auto sm:right-6 sm:w-[420px]">
      <div
        role={failedSave ? "alert" : "status"}
        aria-live={failedSave ? "assertive" : "polite"}
        className="flex items-start gap-3 rounded-brand border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 shadow-lg"
      >
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{message}</p>
          <p className="mt-1">{t(warning.notification_status)}</p>
        </div>
        <button
          type="button"
          aria-label={t("dismiss")}
          onClick={() => setWarnings((current) => current.slice(1))}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-brand text-2xl hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-900"
        >
          <span aria-hidden="true">×</span>
        </button>
      </div>
    </div>
  );
}
