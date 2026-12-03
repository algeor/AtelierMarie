import { notFound } from "next/navigation";
import { Suspense } from "react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { getProduct } from "@/lib/api";
import { ProductGallery } from "@/components/products/ProductGallery";
import { PriceDisplay } from "@/components/products/PriceDisplay";
import { SaveProductButton } from "@/components/products/SaveProductButton";
import { SavedProductFeedback } from "@/components/products/SavedProductFeedback";
import { Badge } from "@/components/ui/Badge";
import { PurchaseAssurance } from "@/components/commerce/PurchaseAssurance";
import { AddToCartSection } from "@/components/products/AddToCartSection";
import { ProductSocialSection } from "@/components/products/ProductSocialSection";
import { ProductRecommendations } from "@/components/products/ProductRecommendations";
import { ProductViewTracker } from "@/components/products/ProductViewTracker";
import type { Locale } from "@/i18n/routing";
import { hasLegalIdentityValue, loadLegalIdentity } from "@/lib/legal";
import {
  buildProductJsonLd,
  getLocalizedAlternates,
  serializeJsonLd,
} from "@/lib/seo";

interface ProductPageProps {
  params: Promise<{ id: string; locale: Locale }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}

function collectionReturnHref(value: string | string[] | undefined): string | undefined {
  if (
    typeof value !== "string" ||
    !/^\/products(?:\?|$)/.test(value) ||
    /[\\#\u0000-\u0020\u007f]/.test(value)
  ) {
    return undefined;
  }
  try {
    decodeURI(value);
    return value;
  } catch {
    return undefined;
  }
}

export async function generateMetadata({
  params,
}: ProductPageProps): Promise<Metadata> {
  const { id, locale } = await params;
  try {
    const product = await getProduct(id, locale);
    const imageUrl = product.primary_image_url ?? product.images[0]?.image_url;
    return {
      title: product.name,
      description: product.description ?? undefined,
      alternates: getLocalizedAlternates(locale, `/products/${id}`),
      openGraph: {
        type: "website",
        title: product.name,
        description: product.description ?? undefined,
        images: imageUrl ? [{ url: imageUrl, alt: product.name }] : undefined,
      },
    };
  } catch {
    const t = await getTranslations({ locale, namespace: "products" });
    return {
      title: t("notFound"),
      alternates: getLocalizedAlternates(locale, `/products/${id}`),
    };
  }
}

export default async function ProductDetailPage({ params, searchParams }: ProductPageProps) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const { id, locale } = await params;
  const t = await getTranslations({ locale, namespace: "products" });
  const returnTo = collectionReturnHref((await searchParams)?.returnTo);
  let product;
  try {
    product = await getProduct(id, locale);
  } catch {
    notFound();
  }

  if (!product.is_active) {
    notFound();
  }
  const productJsonLd = buildProductJsonLd(product, locale);

  const legalIdentity = await loadLegalIdentity();
  const safetyRows = [
    { label: t("productIdentifier"), value: product.id },
    { label: t("responsibleParty"), value: legalIdentity.responsiblePartyName },
    {
      label: t("responsiblePartyAddress"),
      value: legalIdentity.responsiblePartyAddress,
    },
    {
      label: t("responsiblePartyEmail"),
      value: legalIdentity.responsiblePartyEmail,
    },
  ].filter((row) => hasLegalIdentityValue(row.value));

  return (
    <main className="editorial-band px-4 py-6 text-text sm:px-6 lg:px-8 lg:py-16">
      <script
        nonce={nonce}
        type="application/ld+json"
        suppressHydrationWarning
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(productJsonLd) }}
      />
      <ProductViewTracker
        productId={product.id}
        category={product.category}
        valueCents={product.effective_price_cents}
      />
      <div className="mx-auto mb-4 max-w-7xl lg:mb-8">
        <Link
          href={returnTo ?? "/products"}
          locale={locale}
          className="inline-flex min-h-11 items-center gap-2 rounded-pill py-2 text-sm text-muted transition-colors duration-fast hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
        >
          <span aria-hidden="true">←</span>
          {t(returnTo ? "backToResults" : "browseCollection")}
        </Link>
      </div>
      <div className="mx-auto grid max-w-7xl grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,0.85fr)] lg:gap-x-14">
        {/* Keep one purchase section; desktop places its controls after the description. */}
        <div className="flex flex-col gap-4 lg:contents">
          <div className="min-w-0 lg:col-start-2 lg:row-start-1 lg:pt-6">
            <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:gap-4">
              <h1 className="min-w-0 break-words font-heading text-3xl leading-tight text-text md:text-5xl">
                {product.name}
              </h1>
              <SaveProductButton
                productId={product.id}
                productName={product.name}
                variant="inline"
                className="shrink-0"
              />
            </div>
            <SavedProductFeedback productId={product.id} />
            <p className="mt-3 text-2xl font-medium text-muted lg:mt-4">
              <PriceDisplay
                product={product}
                className="text-2xl font-medium text-muted"
              />
            </p>
            <p className="mt-2 text-sm leading-6 text-muted lg:hidden">
              {!product.can_order
                ? t("outOfStock")
                : product.available_now
                  ? t("inStock")
                  : t("craftedLaterShort")}
            </p>
          </div>

          <AddToCartSection
            productId={product.id}
            canOrder={product.can_order}
            availableNow={product.available_now}
            shipsWhenComplete={product.ships_when_complete}
            className="lg:col-start-2 lg:row-start-3"
          />
        </div>

        <div className="min-w-0 lg:col-start-1 lg:row-start-1 lg:row-span-6">
          <ProductGallery
            name={product.name}
            images={product.images}
            video={product.video}
            primaryImageUrl={product.primary_image_url}
          />
        </div>

        <div className="flex min-w-0 flex-col gap-6 lg:contents">
          <PurchaseAssurance className="lg:col-start-2 lg:row-start-4" />
          <div className="flex min-w-0 flex-col gap-6 lg:col-start-2 lg:row-start-2">
            <div className="flex flex-wrap gap-2">
              {product.product_type_name && (
                <Badge>{product.product_type_name}</Badge>
              )}
              {product.category_name && <Badge>{product.category_name}</Badge>}
              {product.labels.map((label) => (
                <span
                  key={label.slug}
                  className="rounded-pill bg-secondary px-3 py-1 text-sm text-secondary-foreground"
                >
                  {label.name}
                </span>
              ))}
            </div>
            {product.description && (
              <p className="max-w-prose text-base leading-7 text-muted">
                {product.description}
              </p>
            )}

            {product.materials && (
              <div>
                <h2 className="mb-2 font-heading text-lg text-text">
                  {t("materials")}
                </h2>
                <p className="text-sm leading-6 text-muted">
                  {product.materials}
                </p>
              </div>
            )}

            {product.days_to_craft !== null && (
              <div>
                <h2 className="mb-2 font-heading text-lg text-text">
                  {t("craftingTime")}
                </h2>
                <p className="text-sm leading-6 text-muted">
                  {t("craftingTimeDays", { count: product.days_to_craft })}
                </p>
              </div>
            )}
          </div>

          <section
            className="editorial-paper-panel rounded-brand p-5 lg:col-start-2 lg:row-start-5"
            aria-labelledby="product-safety-heading"
          >
            <h2
              id="product-safety-heading"
              className="font-heading text-lg text-text"
            >
              {t("safetyTitle")}
            </h2>
            <dl className="mt-3 grid gap-3 text-sm text-muted sm:grid-cols-2">
              {safetyRows.map((row) => (
                <div key={row.label}>
                  <dt className="font-medium text-text">{row.label}</dt>
                  <dd className="break-words">{row.value}</dd>
                </div>
              ))}
            </dl>
            {(product.safety_warnings || product.care_instructions) && (
              <div className="mt-4 space-y-4 text-sm leading-6 text-muted">
                {product.safety_warnings && (
                  <div>
                    <h3 className="font-medium text-text">
                      {t("safetyWarnings")}
                    </h3>
                    <p className="mt-1 whitespace-pre-line">
                      {product.safety_warnings}
                    </p>
                  </div>
                )}
                {product.care_instructions && (
                  <div>
                    <h3 className="font-medium text-text">
                      {t("careInstructions")}
                    </h3>
                    <p className="mt-1 whitespace-pre-line">
                      {product.care_instructions}
                    </p>
                  </div>
                )}
              </div>
            )}
          </section>

          <div className="editorial-note-panel rounded-brand p-5 lg:col-start-2 lg:row-start-6">
            <h2 className="text-sm font-medium text-text">
              {t("faqLinksTitle")}
            </h2>
            <div className="mt-3 flex flex-wrap gap-2 text-sm">
              <Link
                href="/faq#care"
                className="rounded-pill bg-surface px-3 py-2 text-muted transition-colors duration-fast hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              >
                {t("faqCare")}
              </Link>
              <Link
                href="/faq#custom"
                className="rounded-pill bg-surface px-3 py-2 text-muted transition-colors duration-fast hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              >
                {t("faqCustom")}
              </Link>
              <Link
                href="/faq#shipping"
                className="rounded-pill bg-surface px-3 py-2 text-muted transition-colors duration-fast hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              >
                {t("faqShipping")}
              </Link>
            </div>
          </div>
        </div>
      </div>

      <Suspense fallback={null}>
        <ProductRecommendations productId={product.id} locale={locale} />
      </Suspense>

      {/* Social proof — reactions & comments */}
      <div className="mx-auto mt-14 max-w-7xl border-t editorial-divider pt-8">
        <ProductSocialSection productId={product.id} />
      </div>
    </main>
  );
}
