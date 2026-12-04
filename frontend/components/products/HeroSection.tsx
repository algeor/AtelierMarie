import { CHRISTMAS_ENABLED, CHRISTMAS_COLLECTION_HREF } from "@/lib/christmas";
import christmas from "@/components/seasonal/Christmas.module.css";
import Image from "next/image";
import { ChristmasBrand } from "@/components/seasonal/ChristmasBrand";
import { ChristmasEntrance } from "@/components/seasonal/ChristmasEntrance";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { BrandMark } from "@/components/rebrand";
import type { HomeSection, ProductResponse, SiteMediaMap } from "@/lib/types";
import { ProductImage } from "./ProductImage";

interface HeroSectionProps {
  product?: ProductResponse | null;
  siteMedia?: SiteMediaMap | null;
  section?: HomeSection | null;
}

export async function HeroSection({ product, siteMedia, section }: HeroSectionProps) {
  const t = await getTranslations("home");
  const seasonalCopy = CHRISTMAS_ENABLED ? await getTranslations("christmas") : null;
  const heroOverride = siteMedia?.home_hero ?? null;
  const heroImage = section?.image ?? heroOverride ?? product?.video?.poster_url ?? product?.primary_image_url ?? siteMedia?.home_hero_fallback ?? "/rebrand/error-candle.webp";
  const heroImageName = section?.image || heroOverride ? t("heroMediaFallback") : (product?.name ?? t("heroMediaFallback"));
  const cta = section?.cta ?? { label: t("shopCollection"), href: "/products" };

  return (
    <section
      className={`relative isolate min-h-[78svh] overflow-hidden bg-page text-text ${CHRISTMAS_ENABLED ? christmas.hero : ""}`}
      aria-label={t("heroAriaLabel")}
    >
      <ProductImage
        name={heroImageName}
        imageUrl={heroImage}
        priority
        sizes="100vw"
        className={`landing-hero-media absolute inset-0 h-full aspect-auto rounded-none ${CHRISTMAS_ENABLED ? christmas.heroMedia : ""}`}
      />
      <div className={CHRISTMAS_ENABLED ? `absolute inset-0 ${christmas.heroOverlay}` : "absolute inset-0 bg-[linear-gradient(180deg,rgb(var(--color-surface-elevated)/0.7)_0%,rgb(var(--color-page)/0.28)_42%,rgb(var(--color-surface-elevated)/0.52)_100%)] md:bg-[linear-gradient(90deg,rgb(var(--color-surface-elevated)/0.76)_0%,rgb(var(--color-page)/0.26)_42%,rgb(var(--color-page)/0.08)_100%)]"} />
      <div className={`relative z-10 mx-auto flex min-h-[78svh] max-w-7xl flex-col justify-end px-4 py-10 sm:px-6 lg:px-8 md:justify-center md:py-16 ${CHRISTMAS_ENABLED ? christmas.heroContent : ""}`}>
        <div className={`max-w-2xl rebrand-slow-reveal ${CHRISTMAS_ENABLED ? christmas.heroCopy : ""}`}>
          <div className={CHRISTMAS_ENABLED ? christmas.headingBlock : undefined}>
          {seasonalCopy ? <ChristmasBrand eyebrow={seasonalCopy("heroEyebrow")} /> : <>
          <BrandMark
            animated
            title={t("brandMarkTitle")}
            className="mb-4 h-16 w-24 text-accent md:h-20 md:w-28"
          />
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted md:text-sm">
            {section?.subheading ?? t("heroEyebrow")}
          </p>
          </>}
          <h1 className="mt-4 max-w-3xl font-heading text-5xl leading-none text-text sm:text-6xl lg:text-7xl">
            {seasonalCopy ? <>
              <span className={christmas.heroFirstLine}>{seasonalCopy("heroLineOne")}</span><br />
              <em>{seasonalCopy("heroLineTwo")}<br />{seasonalCopy("heroLineThree")}</em>
            </> : section?.heading ?? t("heroTitle")}
          </h1>
          </div>
          <p className="mt-5 max-w-xl text-base leading-7 text-muted sm:text-lg">
            {seasonalCopy ? seasonalCopy("heroDescription") : section?.body ?? t("heroSubtitle")}
          </p>
          <div className={["mt-8 flex flex-col gap-3 sm:flex-row sm:items-center", CHRISTMAS_ENABLED ? christmas.heroActions : ""].join(" ")}>
            <Link
              href={normalizeInternalHref(cta.href)}
              className="inline-flex min-h-[48px] items-center justify-center rounded-brand bg-accent px-6 py-3 text-base font-semibold text-accent-foreground shadow-lg shadow-accent/25 transition-colors duration-fast hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-page"
            >
              {cta.label}
            </Link>
            {seasonalCopy && <Link
              href={CHRISTMAS_COLLECTION_HREF}
              className={christmas.collectionButton}
            >
              {seasonalCopy("collection")}
            </Link>}
          </div>
        </div>
      </div>
      {CHRISTMAS_ENABLED && <>
        <Image src="/seasonal/christmas/ornaments.svg" alt="" aria-hidden="true" width={224} height={192} className={christmas.ornaments} />
        <ChristmasEntrance />
      </>}
    </section>
  );
}

function normalizeInternalHref(href: string) {
  const trimmed = href.trim();
  if (/^[a-z][a-z\d+.-]*:/i.test(trimmed) || /^[/#.]/.test(trimmed)) {
    return trimmed;
  }
  return `/${trimmed}`;
}
