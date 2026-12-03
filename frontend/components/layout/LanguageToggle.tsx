"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { flushSync } from "react-dom";
import { useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { usePathname, useRouter } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { updateLocalePreference } from "@/lib/api";

type LocaleOption = {
  code: Locale;
  flag: string;
};

const LOCALES: readonly LocaleOption[] = [
  { code: "bg", flag: "🇧🇬" },
  { code: "en", flag: "🇬🇧" },
] as const;

/**
 * Language dropdown showing the flag of the CURRENT locale on the trigger,
 * and both locales inside the menu (active one marked with a check).
 * Selecting a language navigates to the equivalent page and persists the
 * choice via cookie + backend sync.
 */
export function LanguageToggle() {
  const t = useTranslations("locale");
  const currentLocale = useLocale() as Locale;
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [isOpen, setIsOpen] = useState(false);
  const id = useId();
  const triggerId = `language-trigger-${id}`;
  const menuId = `language-menu-${id}`;
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const initialFocusIndex = useRef(0);

  const current =
    LOCALES.find((l) => l.code === currentLocale) ?? LOCALES[0]!;

  // Close on click outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        menuRef.current &&
        !menuRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    }

    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) itemRefs.current[initialFocusIndex.current]?.focus();
  }, [isOpen]);

  function openMenu(index = 0) {
    initialFocusIndex.current = index;
    setIsOpen(true);
    if (isOpen) itemRefs.current[index]?.focus();
  }

  function closeMenu() {
    setIsOpen(false);
    triggerRef.current?.focus();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (!isOpen) return;

    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeMenu();
      return;
    }

    if (event.key === "Tab") {
      // Remove menu items before the containing drawer's focus trap handles Tab.
      // Native tabbing then continues from the trigger in either direction.
      flushSync(() => setIsOpen(false));
      triggerRef.current?.focus();
      return;
    }

    const index = itemRefs.current.findIndex(
      (item) => item === document.activeElement,
    );
    let nextIndex: number;
    switch (event.key) {
      case "ArrowDown":
        nextIndex = (index + 1) % LOCALES.length;
        break;
      case "ArrowUp":
        nextIndex = (index - 1 + LOCALES.length) % LOCALES.length;
        break;
      case "Home":
        nextIndex = 0;
        break;
      case "End":
        nextIndex = LOCALES.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    itemRefs.current[nextIndex]?.focus();
  }

  function handleSelect(target: Locale) {
    closeMenu();

    if (target === currentLocale) {
      return;
    }

    // Set cookie for persistence across visits
    document.cookie = `NEXT_LOCALE=${target};path=/;max-age=${60 * 60 * 24 * 365};SameSite=Lax`;

    // Navigate to the same page in the other locale
    const query = searchParams.toString();
    const href = query ? `${pathname}?${query}` : pathname;
    router.replace(href, { locale: target });

    updateLocalePreference(target).catch(() => {
      // Non-critical — best effort
    });
  }

  return (
    <div
      ref={menuRef}
      className="relative"
      onKeyDown={handleKeyDown}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setIsOpen(false);
      }}
    >
      <button
        id={triggerId}
        ref={triggerRef}
        type="button"
        onClick={() => (isOpen ? closeMenu() : openMenu())}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            event.stopPropagation();
            openMenu(event.key === "ArrowDown" ? 0 : LOCALES.length - 1);
          }
        }}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-controls={menuId}
        aria-label={t("changeLanguage")}
        className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center gap-1.5 px-2 rounded-brand transition-colors duration-fast hover:bg-cream focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-brown focus-visible:ring-offset-2 focus-visible:ring-offset-warm-ivory"
      >
        <span aria-hidden="true" className="text-xl leading-none">
          {current.flag}
        </span>
        <span
          aria-hidden="true"
          className="text-xs font-medium uppercase tracking-wide text-charcoal"
        >
          {current.code.toUpperCase()}
        </span>
        <span
          aria-hidden="true"
          className={`text-xs text-soft-brown transition-transform duration-fast ${
            isOpen ? "rotate-180" : ""
          }`}
        >
          ▾
        </span>
      </button>

      {isOpen && (
        <div
          id={menuId}
          role="menu"
          aria-labelledby={triggerId}
          className="absolute right-0 mt-2 w-44 rounded-brand bg-white shadow-lg ring-1 ring-black/5 py-1 z-50"
        >
          {LOCALES.map((option, index) => {
            const isActive = option.code === currentLocale;
            const itemLabel =
              option.code === "en"
                ? t("switchToEnglish")
                : t("switchToBulgarian");
            const optionName =
              option.code === "en" ? t("english") : t("bulgarian");
            return (
              <button
                key={option.code}
                ref={(element) => {
                  itemRefs.current[index] = element;
                }}
                role="menuitem"
                type="button"
                tabIndex={-1}
                onClick={() => handleSelect(option.code)}
                aria-current={isActive ? "true" : undefined}
                aria-label={itemLabel}
                className={`flex w-full items-center gap-3 px-4 py-2 text-sm text-charcoal transition-colors duration-fast hover:bg-cream focus-visible:outline-none focus-visible:bg-cream ${
                  isActive ? "bg-cream" : ""
                }`}
              >
                <span aria-hidden="true" className="text-lg leading-none">
                  {option.flag}
                </span>
                <span className="flex-1 text-left">{optionName}</span>
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="text-soft-brown text-sm"
                  >
                    ✓
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
