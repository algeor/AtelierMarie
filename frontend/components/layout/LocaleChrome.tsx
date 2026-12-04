"use client";

import christmas from "@/components/seasonal/Christmas.module.css";
import { CHRISTMAS_ENABLED } from "@/lib/christmas";
import { usePathname } from "@/i18n/navigation";
import { CartDrawer } from "@/components/cart/CartDrawer";
import { AnnouncementBar } from "@/components/layout/AnnouncementBar";
import { Footer } from "@/components/layout/Footer";
import { Header } from "@/components/layout/Header";
import { CartProvider } from "@/contexts/CartContext";

function isAdminPath(pathname: string): boolean {
  return pathname === "/admin" || pathname.startsWith("/admin/");
}

export function LocaleChrome({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isAtelierPage = pathname === "/atelier" || pathname.startsWith("/atelier/");

  if (isAdminPath(pathname)) {
    return <>{children}</>;
  }

  return (
    <CartProvider>
      <div className={CHRISTMAS_ENABLED ? christmas.storefront : undefined}>
        <AnnouncementBar />
        <Header />
        <CartDrawer />
        {children}
        <Footer isAtelierPage={isAtelierPage} christmasTheme={CHRISTMAS_ENABLED} />
      </div>
    </CartProvider>
  );
}
