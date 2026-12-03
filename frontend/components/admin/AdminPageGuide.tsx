"use client";

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import { usePathname } from "@/i18n/navigation";

type GuideEntry = {
  term: string;
  meaning: string;
};

type GuidePage = {
  key: string;
  match: (pathname: string) => boolean;
};

const GUIDE_PAGES: GuidePage[] = [
  { key: "productNew", match: (path) => path === "/admin/products/new" },
  { key: "productEdit", match: (path) => /^\/admin\/products\/[^/]+\/edit$/.test(path) },
  { key: "products", match: (path) => path === "/admin/products" },
  { key: "orderDetail", match: (path) => /^\/admin\/orders\/[^/]+$/.test(path) },
  { key: "orders", match: (path) => path === "/admin/orders" },
  { key: "inventoryMaterials", match: (path) => path === "/admin/inventory/materials" },
  { key: "inventoryRecipes", match: (path) => path === "/admin/inventory/recipes" },
  { key: "inventoryBatches", match: (path) => path === "/admin/inventory/batches" },
  { key: "inventoryMovements", match: (path) => path === "/admin/inventory/movements" },
  { key: "inventoryValuation", match: (path) => path.startsWith("/admin/inventory/valuation") },
  { key: "inventory", match: (path) => path === "/admin/inventory" },
  { key: "deliveryEcont", match: (path) => path === "/admin/econt" || path === "/admin/delivery/econt" },
  { key: "deliverySpeedy", match: (path) => path === "/admin/speedy" || path === "/admin/delivery/speedy" },
  { key: "delivery", match: (path) => path === "/admin/delivery" },
  { key: "paymentSettings", match: (path) => path === "/admin/settings/payments" },
  { key: "accounting", match: (path) => path === "/admin/accounting" },
  { key: "analytics", match: (path) => path === "/admin/analytics" },
  { key: "taxonomy", match: (path) => path === "/admin/taxonomy" },
  { key: "siteMedia", match: (path) => path === "/admin/site-media" },
  { key: "home", match: (path) => path === "/admin/home" },
  { key: "atelier", match: (path) => path === "/admin/atelier" },
  { key: "privacy", match: (path) => path === "/admin/privacy" },
  { key: "seoPages", match: (path) => path === "/admin/seo-pages" },
  { key: "terms", match: (path) => path === "/admin/terms" },
  { key: "cookies", match: (path) => path === "/admin/cookies" },
  { key: "legal", match: (path) => path === "/admin/legal" },
  { key: "faq", match: (path) => path === "/admin/faq" },
  { key: "promotions", match: (path) => path === "/admin/promotions" },
  { key: "dashboard", match: (path) => path === "/admin" },
];

function currentGuideKey(pathname: string): string {
  return GUIDE_PAGES.find((page) => page.match(pathname))?.key ?? "generic";
}

export function AdminPageGuide() {
  const pathname = usePathname();
  const t = useTranslations("admin.pageGuide");
  const guideKey = useMemo(() => currentGuideKey(pathname), [pathname]);
  const steps = t.raw(`pages.${guideKey}.steps`) as string[];
  const watch = t.raw(`pages.${guideKey}.watch`) as string[];
  const glossary = t.raw(`pages.${guideKey}.glossary`) as GuideEntry[];

  return (
    <details key={pathname} className="mb-6 rounded-brand border border-admin-border/60 bg-admin-surface px-4 text-sm text-admin-muted">
      <summary className="cursor-pointer py-3 font-semibold text-admin-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-focus">{t("eyebrow")}</summary>
      <div className="pb-4">
      <div className="flex flex-col gap-2 lg:flex-row lg:items-start lg:justify-between">
        <p className="max-w-3xl leading-6 text-admin-text">{t(`pages.${guideKey}.purpose`)}</p>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <div>
          <h3 className="font-semibold text-admin-text">{t("howTitle")}</h3>
          <ol className="mt-2 list-decimal space-y-1 pl-5 leading-6">
            {steps.map((step) => <li key={step}>{step}</li>)}
          </ol>
        </div>
        <div>
          <h3 className="font-semibold text-admin-text">{t("watchTitle")}</h3>
          <ul className="mt-2 list-disc space-y-1 pl-5 leading-6">
            {watch.map((item) => <li key={item}>{item}</li>)}
          </ul>
        </div>
        <div>
          <h3 className="font-semibold text-admin-text">{t("glossaryTitle")}</h3>
          <dl className="mt-2 space-y-2 leading-6">
            {glossary.map((entry) => (
              <div key={entry.term}>
                <dt className="font-semibold text-admin-text">{entry.term}</dt>
                <dd>{entry.meaning}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
      </div>
    </details>
  );
}
