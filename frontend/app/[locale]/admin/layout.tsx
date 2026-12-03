import { AdminProvider } from "@/contexts/AdminContext";
import { AdminGuard } from "@/components/admin/AdminGuard";
import { AdminShell } from "@/components/admin/AdminShell";
import { MediaStorageNotice } from "@/components/admin/MediaStorageNotice";
import type { Locale } from "@/i18n/routing";
import { getLocalizedAlternates } from "@/lib/seo";

export async function generateMetadata({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  return {
    title: "Admin | Atelier Marie",
    robots: {
      index: false,
      follow: false,
    },
    alternates: getLocalizedAlternates(locale, "/admin"),
  };
}

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <AdminProvider>
      <AdminGuard>
        <AdminShell>{children}<MediaStorageNotice /></AdminShell>
      </AdminGuard>
    </AdminProvider>
  );
}
