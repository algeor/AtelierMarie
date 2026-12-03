"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { useSavedProducts } from "@/contexts/SavedProductsContext";
import { UserAvatar } from "@/components/auth/UserAvatar";

interface UserMenuProps {
  onNavigate?: () => void;
}

export function UserMenu({ onNavigate }: UserMenuProps) {
  const t = useTranslations("auth");
  const { user, logout, isLoggingOut, logoutError } = useAuth();
  const { savedCount } = useSavedProducts();
  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const disclosureId = useId();

  // Close on click outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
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

  function handleNavigate() {
    setIsOpen(false);
    onNavigate?.();
  }

  async function handleSignOut() {
    if (isLoggingOut) return;
    if (await logout()) setIsOpen(false);
  }

  return (
    <div
      ref={menuRef}
      className="relative"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !isOpen) return;
        event.preventDefault();
        event.stopPropagation();
        setIsOpen(false);
        triggerRef.current?.focus();
      }}
    >
      <button
        type="button"
        ref={triggerRef}
        onClick={() => setIsOpen(!isOpen)}
        aria-expanded={isOpen}
        aria-controls={disclosureId}
        aria-label={t("myAccount")}
        className="flex items-center gap-2 rounded-brand p-1 transition-colors duration-fast hover:bg-cream focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-brown focus-visible:ring-offset-2 focus-visible:ring-offset-warm-ivory"
      >
        {user ? (
          <UserAvatar
            name={user.name}
            email={user.email}
            avatarUrl={user.avatar_url}
          />
        ) : null}
      </button>

      {isOpen && (
        <div
          id={disclosureId}
          aria-busy={isLoggingOut}
          className="absolute right-0 mt-2 w-48 rounded-brand bg-white shadow-lg ring-1 ring-black/5 py-1 z-50"
        >
          <Link
            href="/account"
            onClick={handleNavigate}
            className="block px-4 py-2 text-sm text-charcoal hover:bg-cream transition-colors duration-fast"
          >
            {t("myAccount")}
          </Link>
          <Link
            href="/orders"
            onClick={handleNavigate}
            className="block px-4 py-2 text-sm text-charcoal hover:bg-cream transition-colors duration-fast"
          >
            {t("myOrders")}
          </Link>
          <Link
            href="/account#saved-products"
            onClick={handleNavigate}
            className="flex items-center justify-between gap-3 px-4 py-2 text-sm text-charcoal transition-colors duration-fast hover:bg-cream"
          >
            <span>{t("savedProducts")}</span>
            {savedCount > 0 && (
              <span className="rounded-pill bg-champagne-beige/70 px-2 py-0.5 text-xs text-soft-brown">
                {savedCount}
              </span>
            )}
          </Link>
          {logoutError && (
            <p role="alert" className="px-4 py-2 text-sm text-error">
              {logoutError}
            </p>
          )}
          <button
            type="button"
            onClick={handleSignOut}
            disabled={isLoggingOut}
            className="block w-full text-left px-4 py-2 text-sm text-charcoal hover:bg-cream transition-colors duration-fast disabled:cursor-wait disabled:opacity-70"
          >
            {t(isLoggingOut ? "signingOut" : logoutError ? "tryAgain" : "signOut")}
          </button>
        </div>
      )}
    </div>
  );
}
