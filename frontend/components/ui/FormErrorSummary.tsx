"use client";

import { useEffect, useId, useRef } from "react";
import { useTranslations } from "next-intl";

export type FormErrorSummaryItem = { id: string; label: string; message: string; targetId: string };

export function FormErrorSummary({ items, focusRequest }: { items: FormErrorSummaryItem[]; focusRequest: number }) {
  const t = useTranslations("common");
  const headingId = useId();
  const summaryRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!focusRequest || !summaryRef.current) return;
    summaryRef.current.focus({ preventScroll: true });
    summaryRef.current.scrollIntoView?.({ block: "start", behavior: "instant" });
  }, [focusRequest]);
  if (!items.length) return null;
  return (
    <div ref={summaryRef} tabIndex={-1} aria-labelledby={headingId} className="mb-6 scroll-mt-28 rounded-brand border border-red-200 bg-red-50 p-4 text-sm text-red-800 focus:outline-none focus:ring-2 focus:ring-red-700">
      <h2 id={headingId} className="font-semibold">{t("formErrorSummary")}</h2>
      <ul className="mt-2 list-disc space-y-2 pl-5">
        {items.map((item) => <li key={item.id}>
          <a href={"#" + item.targetId} className="rounded underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700" onClick={(event) => {
            event.preventDefault();
            const target = document.getElementById(item.targetId);
            target?.focus({ preventScroll: true });
            const group = target?.closest<HTMLElement>("[data-field-group]") ?? target?.parentElement;
            if (group) { group.style.scrollMarginTop = "7rem"; group.scrollIntoView?.({ block: "start", behavior: "instant" }); }
          }}>{item.label}: {item.message}</a>
        </li>)}
      </ul>
    </div>
  );
}
