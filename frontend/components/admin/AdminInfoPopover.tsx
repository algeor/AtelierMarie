"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type FocusEvent, type PointerEvent as ReactPointerEvent } from "react";
import { useTranslations } from "next-intl";
import { Portal } from "@/components/ui/Portal";
import { cn } from "@/lib/utils";

type AdminInfoPopoverProps = { content: string; ariaLabel?: string; fieldLabel?: string; closeLabel?: string; className?: string };

export function AdminInfoPopover({ content, ariaLabel, fieldLabel, closeLabel, className }: AdminInfoPopoverProps) {
  const t = useTranslations("admin");
  const common = useTranslations("common");
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ left: 16, top: 16, width: 320, maxHeight: 320 });
  const popoverId = useId();
  const rootRef = useRef<HTMLSpanElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLSpanElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suppressFocusRef = useRef(false);
  const interactionRef = useRef<"mouse" | "touch" | "keyboard" | null>(null);
  const triggerLabel = ariaLabel ?? (fieldLabel ? t("moreInfoAbout", { field: fieldLabel }) : t("moreInfo"));
  const dismissLabel = closeLabel ?? common("close");

  function contains(target: EventTarget | null) {
    return target instanceof Node && Boolean(rootRef.current?.contains(target) || panelRef.current?.contains(target));
  }
  function cancelClose() {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    closeTimerRef.current = null;
  }
  function dismiss(returnFocus = false) {
    cancelClose();
    setOpen(false);
    if (returnFocus) { suppressFocusRef.current = true; triggerRef.current?.focus(); }
  }
  function closeSoon() {
    cancelClose();
    if (interactionRef.current === "touch") return;
    closeTimerRef.current = setTimeout(() => {
      if (interactionRef.current !== "keyboard" || !contains(document.activeElement)) setOpen(false);
    }, 120);
  }
  function handlePointerDown(event: ReactPointerEvent) {
    cancelClose();
    interactionRef.current = event.pointerType === "touch" ? "touch" : "mouse";
  }
  function handlePointerEnter(event: ReactPointerEvent) {
    if (event.pointerType === "mouse" && interactionRef.current === "touch") interactionRef.current = "mouse";
  }
  function handleBlur(event: FocusEvent) {
    if (!contains(event.relatedTarget)) { interactionRef.current = null; suppressFocusRef.current = false; dismiss(); }
  }

  useLayoutEffect(() => {
    if (!open) return;
    function updatePosition() {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const viewport = window.visualViewport;
      const viewportLeft = viewport?.offsetLeft ?? 0;
      const viewportTop = viewport?.offsetTop ?? 0;
      const width = Math.min(320, (viewport?.width ?? window.innerWidth) - 32);
      const bottom = viewportTop + (viewport?.height ?? window.innerHeight) - 16;
      const left = Math.max(viewportLeft + 16, Math.min(rect.left, viewportLeft + (viewport?.width ?? window.innerWidth) - width - 16));
      const below = bottom - rect.bottom - 8;
      const above = rect.top - viewportTop - 24;
      const height = panelRef.current?.getBoundingClientRect().height ?? 120;
      const openAbove = below < height && above > below;
      const maxHeight = Math.max(44, openAbove ? above : below);
      const top = openAbove ? Math.max(viewportTop + 16, rect.top - Math.min(height, maxHeight) - 8) : Math.max(viewportTop + 16, rect.bottom + 8);
      setPosition({ left, top: Math.min(top, bottom - Math.min(height, maxHeight)), width, maxHeight });
    }
    updatePosition();
    const frame = requestAnimationFrame(updatePosition);
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(updatePosition) : null;
    if (panelRef.current) observer?.observe(panelRef.current);
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    window.visualViewport?.addEventListener("resize", updatePosition);
    window.visualViewport?.addEventListener("scroll", updatePosition);
    return () => {
      cancelAnimationFrame(frame); observer?.disconnect();
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
      window.visualViewport?.removeEventListener("resize", updatePosition);
      window.visualViewport?.removeEventListener("scroll", updatePosition);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => { if (!contains(event.target)) dismiss(); };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.stopPropagation(); dismiss(contains(document.activeElement)); }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape); };
  }, [open]);
  useEffect(() => () => cancelClose(), []);

  return (
    <span ref={rootRef} className={cn("inline-flex align-middle", className)} onMouseEnter={() => { cancelClose(); setOpen(true); }} onMouseLeave={closeSoon} onBlur={handleBlur}
      onPointerDownCapture={handlePointerDown} onPointerEnter={handlePointerEnter} onKeyDownCapture={() => { interactionRef.current = "keyboard"; }}>
      <button ref={triggerRef} type="button" aria-label={triggerLabel} aria-expanded={open} aria-haspopup="dialog" aria-controls={open ? popoverId : undefined}
        onClick={() => { suppressFocusRef.current = false; setOpen(true); }}
        onFocus={() => { interactionRef.current ??= "keyboard"; if (!suppressFocusRef.current) setOpen(true); }}
        onKeyDown={(event) => { if (event.key === "Tab" && !event.shiftKey && open) { event.preventDefault(); closeRef.current?.focus(); } }}
        className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-brown focus-visible:ring-offset-2 focus-visible:ring-offset-warm-ivory lg:h-6 lg:w-6">
        <span aria-hidden="true" className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-soft-brown/35 bg-cream text-xs font-bold leading-none text-soft-brown hover:border-charcoal hover:text-charcoal">i</span>
      </button>
      {open && <Portal>
        <span className="admin-workspace">
        <span ref={panelRef} id={popoverId} role="dialog" aria-label={triggerLabel} style={{ position: "fixed", ...position }}
          className="z-[120] block overflow-y-auto rounded-brand border border-champagne-beige bg-cream p-3 text-left text-sm font-normal leading-6 text-charcoal shadow-lg"
          onMouseEnter={cancelClose} onMouseLeave={closeSoon} onBlur={handleBlur}
          onPointerDownCapture={handlePointerDown} onPointerEnter={handlePointerEnter} onKeyDownCapture={() => { interactionRef.current = "keyboard"; }}>
          <button ref={closeRef} type="button" aria-label={dismissLabel} onClick={() => dismiss(true)}
            onKeyDown={(event) => {
              if (event.key !== "Tab") return;
              event.preventDefault();
              if (event.shiftKey) { triggerRef.current?.focus(); return; }
              const controls = Array.from(document.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]'))
                .filter((node) => !node.closest('[inert], [hidden], [aria-hidden="true"]') && !panelRef.current?.contains(node) && node.getClientRects().length > 0);
              const next = controls[controls.indexOf(triggerRef.current!) + 1];
              dismiss(!next); next?.focus();
            }}
            className="absolute right-1 top-1 inline-flex h-11 w-11 items-center justify-center rounded-full text-sm font-semibold text-soft-brown hover:bg-champagne-beige/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-brown lg:right-2 lg:top-2 lg:h-6 lg:w-6">X</button>
          <span className="block pr-10 whitespace-pre-wrap lg:pr-7">{content}</span>
        </span>
        </span>
      </Portal>}
    </span>
  );
}
