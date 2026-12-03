"use client";

import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { PRODUCT_VIEWS, type ProductView } from "./productView";

interface ProductViewSwitcherProps {
  value: ProductView;
  onChange: (view: ProductView) => void;
}

export function ProductViewSwitcher({ value, onChange }: ProductViewSwitcherProps) {
  const t = useTranslations("products");
  return (
    <div
      role="group"
      aria-label={t("viewLabel")}
      className="inline-flex shrink-0 items-center gap-1 rounded-brand border border-border/35 bg-page/70 p-1"
    >
      {PRODUCT_VIEWS.map((view) => (
        <button
          key={view}
          type="button"
          aria-label={t(`views.${view}`)}
          title={t(`views.${view}`)}
          aria-pressed={value === view}
          onClick={() => onChange(view)}
          className={cn(
            "inline-flex h-11 w-11 items-center justify-center rounded-brand transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-page",
            value === view
              ? "bg-text text-page"
              : "text-muted hover:bg-surface hover:text-text",
          )}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="h-5 w-5" aria-hidden="true">
            {view === "grid" ? (
              <>
                <rect x="3" y="3" width="7" height="7" rx="1" />
                <rect x="14" y="3" width="7" height="7" rx="1" />
                <rect x="3" y="14" width="7" height="7" rx="1" />
                <rect x="14" y="14" width="7" height="7" rx="1" />
              </>
            ) : view === "compact" ? (
              [3, 10, 17].flatMap((y) => [3, 10, 17].map((x) => (
                <rect key={`${x}-${y}`} x={x} y={y} width="4" height="4" rx="0.5" />
              )))
            ) : (
              <>
                <rect x="3" y="4" width="5" height="5" rx="1" />
                <rect x="3" y="15" width="5" height="5" rx="1" />
                <path strokeLinecap="round" d="M12 5h9M12 8h6M12 16h9M12 19h6" />
              </>
            )}
          </svg>
        </button>
      ))}
    </div>
  );
}
