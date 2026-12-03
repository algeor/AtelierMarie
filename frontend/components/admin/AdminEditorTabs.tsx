"use client";

import { useRef, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "@/lib/utils";

type EditorTab<T extends string> = { value: T; label: ReactNode; disabled?: boolean };

export function AdminEditorTabs<T extends string>({
  idPrefix, label, tabs, value, onChange, className,
}: {
  idPrefix: string;
  label: string;
  tabs: EditorTab<T>[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
}) {
  const refs = useRef(new Map<T, HTMLButtonElement>());
  const enabled = tabs.filter((tab) => !tab.disabled);
  const entryValue = enabled.some((tab) => tab.value === value) ? value : enabled[0]?.value;

  function navigate(event: KeyboardEvent<HTMLButtonElement>, current: T) {
    if (event.altKey || event.ctrlKey || event.metaKey || enabled.length === 0) return;
    const index = enabled.findIndex((tab) => tab.value === current);
    let next: EditorTab<T> | undefined;
    switch (event.key) {
      case "ArrowRight": next = enabled[(index + 1) % enabled.length]; break;
      case "ArrowLeft": next = enabled[(index - 1 + enabled.length) % enabled.length]; break;
      case "Home": next = enabled[0]; break;
      case "End": next = enabled[enabled.length - 1]; break;
      default: return;
    }
    if (!next) return;
    event.preventDefault();
    refs.current.get(next.value)?.focus();
    onChange(next.value);
  }

  return (
    <div role="tablist" aria-label={label} aria-orientation="horizontal" className={cn("mt-4 flex gap-2 overflow-x-auto", className)}>
      {tabs.map((tab) => (
        <button
          key={tab.value}
          ref={(node) => { if (node) refs.current.set(tab.value, node); else refs.current.delete(tab.value); }}
          id={`${idPrefix}-tab-${tab.value}`}
          type="button"
          role="tab"
          aria-selected={value === tab.value}
          aria-controls={`${idPrefix}-panel-${tab.value}`}
          disabled={tab.disabled}
          tabIndex={entryValue === tab.value ? 0 : -1}
          onClick={() => onChange(tab.value)}
          onKeyDown={(event) => navigate(event, tab.value)}
          className={cn(
            "min-h-10 whitespace-nowrap rounded-brand px-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-focus focus-visible:ring-offset-2 focus-visible:ring-offset-admin-surface",
            value === tab.value ? "bg-charcoal text-white" : "bg-warm-ivory text-soft-brown hover:bg-champagne-beige/50 hover:text-charcoal",
            tab.disabled && "cursor-not-allowed opacity-50",
          )}
        >{tab.label}</button>
      ))}
    </div>
  );
}

export function AdminEditorPanel({ idPrefix, value, active, children, className }: {
  idPrefix: string; value: string; active: boolean; children: ReactNode; className?: string;
}) {
  return (
    <div id={`${idPrefix}-panel-${value}`} role="tabpanel" aria-labelledby={`${idPrefix}-tab-${value}`} hidden={!active} className={className}>
      {active ? children : null}
    </div>
  );
}
