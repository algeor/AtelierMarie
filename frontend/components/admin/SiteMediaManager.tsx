"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import { ImageCropEditor } from "@/components/admin/ImageCropEditor";
import { AdminTranslationGapButton, MissingBgLabel, isMissingTranslation, type AdminTranslationGap } from "@/components/admin/AdminTranslationGaps";
import { SaveConfirmation } from "@/components/admin/SaveConfirmation";
import { Button } from "@/components/ui/Button";
import { DeleteIconButton } from "@/components/ui/DeleteIconButton";
import {
  clearAboutItemImage,
  clearAboutSectionImage,
  clearHomeSectionImage,
  clearSiteMediaImage,
  getAdminAbout,
  getAdminHome,
  getAdminSiteMedia,
  updateAboutItem,
  uploadAboutItemImage,
  uploadAboutSectionImage,
  uploadHomeSectionImage,
  uploadSiteMediaImage,
} from "@/lib/api";
import { resolveMediaUrl } from "@/lib/media";
import type { AboutItemAdmin, AboutSectionAdmin, HomeSectionAdmin, SiteMediaAssetAdmin } from "@/lib/types";

const ABOUT_FALLBACK_KEYS: Partial<Record<string, SiteMediaAssetAdmin["key"]>> = {
  hero: "atelier_hero_fallback",
  story: "atelier_story_fallback",
  atelier: "atelier_atelier_fallback",
  collections: "atelier_collections_fallback",
  process: "atelier_process_fallback",
};

const HOME_FALLBACK_KEYS: Partial<Record<string, SiteMediaAssetAdmin["key"]>> = {
  hero: "home_hero_fallback",
  collections: "home_collections_fallback",
};

const IMAGE_SECTION_TYPES = new Set(["hero", "text_image", "collections"]);

type CollectionItemTextDraft = {
  title_en: string;
  title_bg: string | null;
  text_en: string | null;
  text_bg: string | null;
  link_href: string | null;
};

export function SiteMediaManager() {
  const t = useTranslations("admin.contentMedia");
  const [assets, setAssets] = useState<SiteMediaAssetAdmin[]>([]);
  const [aboutSections, setAboutSections] = useState<AboutSectionAdmin[]>([]);
  const [homeSections, setHomeSections] = useState<HomeSectionAdmin[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [saveNotice, setSaveNotice] = useState<{ id: number; message: string } | null>(null);
  const mutationPendingRef = useRef(false);
  const saveNoticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  async function refresh() {
    const [siteMedia, about, home] = await Promise.all([getAdminSiteMedia(), getAdminAbout(), getAdminHome()]);
    setAssets(siteMedia.assets);
    setAboutSections(about.sections);
    setHomeSections(home.sections);
  }

  useEffect(() => {
    refresh().catch(() => setError(t("loadError")));
    // Initialize once; subsequent actions reconcile only their own media or text.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    return () => {
      if (saveNoticeTimerRef.current) clearTimeout(saveNoticeTimerRef.current);
    };
  }, []);

  function showSaved(message: string) {
    if (saveNoticeTimerRef.current) clearTimeout(saveNoticeTimerRef.current);
    setSaveNotice((current) => ({ id: (current?.id ?? 0) + 1, message }));
    saveNoticeTimerRef.current = setTimeout(() => setSaveNotice(null), 3200);
  }

  async function run<T>(key: string, action: () => Promise<T>, apply: (updated: T) => void, message: string): Promise<T | undefined> {
    if (mutationPendingRef.current) return undefined;
    mutationPendingRef.current = true;
    setBusyKey(key);
    setError(null);
    if (saveNoticeTimerRef.current) clearTimeout(saveNoticeTimerRef.current);
    setSaveNotice(null);
    try {
      const updated = await action();
      apply(updated);
      showSaved(message);
      return updated;
    } catch {
      setError(t("saveError"));
      return undefined;
    } finally {
      mutationPendingRef.current = false;
      setBusyKey(null);
    }
  }

  function replaceAsset(updated: SiteMediaAssetAdmin) {
    setAssets((current) => current.map((asset) => asset.key === updated.key ? updated : asset));
  }

  function replaceHomeImage(updated: HomeSectionAdmin) {
    setHomeSections((current) => current.map((section) => section.slug === updated.slug ? { ...section, image: updated.image, image_id: updated.image_id } : section));
  }

  function replaceAboutImage(updated: AboutSectionAdmin) {
    setAboutSections((current) => current.map((section) => section.slug === updated.slug ? { ...section, image: updated.image, image_id: updated.image_id } : section));
  }

  function replaceItem(slug: string, id: number, fields: Partial<AboutItemAdmin>) {
    setAboutSections((current) => current.map((section) => section.slug === slug ? {
      ...section, items: section.items.map((item) => item.id === id ? { ...item, ...fields } : item),
    } : section));
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-semibold text-charcoal">{t("title")}</h1>
        <p className="mt-1 text-sm text-soft-brown">{t("intro")}</p>
      </div>

      {error ? (
        <div role="alert" className="rounded-brand border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      ) : null}
      {saveNotice ? <SaveConfirmation key={saveNotice.id} message={saveNotice.message} /> : null}

      <MediaGroup title={t("mainImages")}>
        {assets.filter((asset) => !asset.key.endsWith("_fallback")).map((asset) => (
          <MediaAssetCard
            key={asset.key}
            asset={asset}
            disabled={busyKey !== null}
            busy={busyKey === asset.key}
            onUpload={(file) => run(asset.key, () => uploadSiteMediaImage(asset.key, file), replaceAsset, t("imageSaved", { name: t("catalog." + asset.key + ".label") }))}
            onClear={() => run(asset.key, () => clearSiteMediaImage(asset.key), replaceAsset, t("imageCleared", { name: t("catalog." + asset.key + ".label") }))}
          />
        ))}

        {homeSections.filter((section) => IMAGE_SECTION_TYPES.has(section.type)).map((section) => {
          const fallbackUrl = fallbackUrlForHomeSection(section, assets);
          return (
            <AboutSectionMediaCard
              key={`home-section-${section.slug}`}
              section={section}
              scope="home"
              fallbackUrl={fallbackUrl}
              disabled={busyKey !== null}
            busy={busyKey === `home-section-${section.slug}`}
              onUpload={(file) => run(`home-section-${section.slug}`, () => uploadHomeSectionImage(section.slug, file), replaceHomeImage, t("imageSaved", { name: section.heading_en }))}
              onClear={() => run(`home-section-${section.slug}`, () => clearHomeSectionImage(section.slug), replaceHomeImage, t("imageCleared", { name: section.heading_en }))}
            />
          );
        })}

        {aboutSections.filter((section) => IMAGE_SECTION_TYPES.has(section.type)).map((section) => {
          const fallbackUrl = fallbackUrlForAboutSection(section, assets);
          return (
            <AboutSectionMediaCard
              key={`about-section-${section.slug}`}
              section={section}
              scope="atelier"
              fallbackUrl={fallbackUrl}
              disabled={busyKey !== null}
            busy={busyKey === `about-section-${section.slug}`}
              onUpload={(file) => run(`about-section-${section.slug}`, () => uploadAboutSectionImage(section.slug, file), replaceAboutImage, t("imageSaved", { name: section.heading_en }))}
              onClear={() => run(`about-section-${section.slug}`, () => clearAboutSectionImage(section.slug), replaceAboutImage, t("imageCleared", { name: section.heading_en }))}
            />
          );
        })}

        {aboutSections.filter((section) => section.type === "collections").flatMap((section) => {
          const fallbackUrl = section.image || fallbackUrlForAboutSection(section, assets);
          return section.items.map((item) => (
            <AboutItemMediaCard
              key={`about-item-${item.id}`}
              section={section}
              item={item}
              fallbackUrl={fallbackUrl}
              disabled={busyKey !== null}
            busy={busyKey === `about-item-${item.id}`}
              onSaveText={(draft) => run(`about-item-${item.id}`, () => updateAboutItem(section.slug, item.id, draft), (updated) => replaceItem(section.slug, item.id, textDraftFromItem(updated)), t("textSaved", { name: item.title_en }))}
              onUpload={(file) => run(`about-item-${item.id}`, () => uploadAboutItemImage(section.slug, item.id, file), (updated) => replaceItem(section.slug, item.id, { image: updated.image, image_id: updated.image_id }), t("imageSaved", { name: item.title_en }))}
              onClear={() => run(`about-item-${item.id}`, () => clearAboutItemImage(section.slug, item.id), (updated) => replaceItem(section.slug, item.id, { image: updated.image, image_id: updated.image_id }), t("imageCleared", { name: item.title_en }))}
            />
          ));
        })}
      </MediaGroup>

      <MediaGroup title={t("fallbackImages")}>
        {assets.filter((asset) => asset.key.endsWith("_fallback")).map((asset) => (
          <MediaAssetCard
            key={asset.key}
            asset={asset}
            disabled={busyKey !== null}
            busy={busyKey === asset.key}
            onUpload={(file) => run(asset.key, () => uploadSiteMediaImage(asset.key, file), replaceAsset, t("imageSaved", { name: t("catalog." + asset.key + ".label") }))}
            onClear={() => run(asset.key, () => clearSiteMediaImage(asset.key), replaceAsset, t("imageCleared", { name: t("catalog." + asset.key + ".label") }))}
          />
        ))}
      </MediaGroup>
    </div>
  );
}

function MediaGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="font-heading text-xl font-semibold text-charcoal">{title}</h2>
      <div className="grid gap-4 lg:grid-cols-2">{children}</div>
    </section>
  );
}

function MediaAssetCard({
  asset,
  busy,
  disabled,
  onUpload,
  onClear,
}: {
  asset: SiteMediaAssetAdmin;
  busy: boolean;
  disabled: boolean;
  onUpload: (file: File) => Promise<unknown>;
  onClear: () => void;
}) {
  const t = useTranslations("admin.contentMedia");
  const previewUrl = resolveMediaUrl(asset.thumbnail_url || asset.effective_url);
  const pageImageUrl = resolveMediaUrl(asset.effective_url);
  const isCustom = Boolean(asset.image_url);
  const [showPagePreview, setShowPagePreview] = useState(false);
  const [cropFile, setCropFile] = useState<File | null>(null);
  const uploadRef = useRef<HTMLInputElement>(null);
  const cropAspect = cropAspectForSiteMedia(asset.key);
  const assetLabel = t("catalog." + asset.key + ".label");
  const cropHint = t("cropHint", { name: assetLabel });

  return (
    <article className="rounded-brand border border-champagne-beige bg-cream p-4 shadow-sm">
      <div className="grid gap-4 sm:grid-cols-[9rem_1fr]">
        <div className="relative aspect-[4/5] overflow-hidden rounded-brand border border-champagne-beige bg-warm-ivory">
          {previewUrl ? (
            <Image
              src={previewUrl}
              alt=""
              fill
              sizes="144px"
              className="object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center px-3 text-center text-xs text-soft-brown">{t("noImage")}</div>
          )}
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="font-heading text-xl text-charcoal">{assetLabel}</h2>
              <p className="mt-1 font-mono text-xs text-soft-brown">{asset.key}</p>
            </div>
            <span className="rounded-brand bg-warm-ivory px-2 py-1 text-xs font-medium text-soft-brown">
              {isCustom ? t("custom") : asset.default_url ? t("default") : t("empty")}
            </span>
          </div>
          <p className="mt-3 text-sm leading-6 text-soft-brown">{t("catalog." + asset.key + ".description")}</p>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <label className="inline-flex min-h-10 cursor-pointer items-center rounded-brand border border-champagne-beige px-3 text-sm text-soft-brown hover:bg-champagne-beige/40">
              {t("upload")}
              <input
                ref={uploadRef}
                type="file"
                aria-label={t("uploadNamed", { name: assetLabel })}
                accept="image/jpeg,image/png"
                className="sr-only"
                disabled={disabled}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) setCropFile(file);
                  event.target.value = "";
                }}
              />
            </label>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setShowPagePreview((current) => !current)}
            >
              {showPagePreview ? t("hidePreview") : t("preview")}
            </Button>
            {busy ? <span className="text-sm text-soft-brown">{t("saving")}</span> : null}
            {isCustom ? <DeleteIconButton label={t("clear", { name: assetLabel })} disabled={disabled} onClick={onClear} /> : null}
          </div>
        </div>
      </div>
      {showPagePreview ? <PageContextPreview asset={asset} imageUrl={pageImageUrl} /> : null}
      {cropFile ? (
        <ImageCropEditor
          file={cropFile}
          returnFocusRef={uploadRef}
          aspect={cropAspect}
          title={t("adjust", { name: assetLabel })}
          hint={cropHint}
          onConfirm={async (framedFile) => {
            setCropFile(null);
            await onUpload(framedFile);
            uploadRef.current?.focus();
          }}
          onCancel={() => setCropFile(null)}
        />
      ) : null}
    </article>
  );
}

function AboutSectionMediaCard({
  section,
  scope,
  fallbackUrl,
  busy,
  disabled,
  onUpload,
  onClear,
}: {
  section: AboutSectionAdmin | HomeSectionAdmin;
  scope: "atelier" | "home";
  fallbackUrl: string | null;
  busy: boolean;
  disabled: boolean;
  onUpload: (file: File) => Promise<unknown>;
  onClear: () => void;
}) {
  const t = useTranslations("admin.contentMedia");
  const imageUrl = resolveMediaUrl(section.image || fallbackUrl);
  const isCustom = Boolean(section.image);
  const [showPagePreview, setShowPagePreview] = useState(false);
  const [cropFile, setCropFile] = useState<File | null>(null);
  const uploadRef = useRef<HTMLInputElement>(null);
  const label = t("sectionImage", { name: section.heading_en });
  const description = t(descriptionKeyForSection(section, scope));
  const cropAspect = cropAspectForSection(section);

  return (
    <article className="rounded-brand border border-champagne-beige bg-cream p-4 shadow-sm">
      <div className="grid gap-4 sm:grid-cols-[9rem_1fr]">
        <div className="relative aspect-[4/5] overflow-hidden rounded-brand border border-champagne-beige bg-warm-ivory">
          {imageUrl ? (
            <Image src={imageUrl} alt="" fill sizes="144px" className="object-cover" />
          ) : (
            <div className="flex h-full w-full items-center justify-center px-3 text-center text-xs text-soft-brown">{t("noImage")}</div>
          )}
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="font-heading text-xl text-charcoal">{label}</h2>
              <p className="mt-1 font-mono text-xs text-soft-brown">{scope}/{section.slug} · {section.type}</p>
            </div>
            <span className="rounded-brand bg-warm-ivory px-2 py-1 text-xs font-medium text-soft-brown">
              {isCustom ? t("custom") : fallbackUrl ? t("usesFallback") : t("empty")}
            </span>
          </div>
          <p className="mt-3 text-sm leading-6 text-soft-brown">{description}</p>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <label className="inline-flex min-h-10 cursor-pointer items-center rounded-brand border border-champagne-beige px-3 text-sm text-soft-brown hover:bg-champagne-beige/40">
              {t("upload")}
              <input
                ref={uploadRef}
                type="file"
                aria-label={t("uploadNamed", { name: label })}
                accept="image/jpeg,image/png"
                className="sr-only"
                disabled={disabled}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) setCropFile(file);
                  event.target.value = "";
                }}
              />
            </label>
            <Button type="button" variant="secondary" size="sm" onClick={() => setShowPagePreview((current) => !current)}>
              {showPagePreview ? t("hidePreview") : t("preview")}
            </Button>
            {busy ? <span className="text-sm text-soft-brown">{t("saving")}</span> : null}
            {isCustom ? <DeleteIconButton label={t("clear", { name: label })} disabled={disabled} onClick={onClear} /> : null}
          </div>
        </div>
      </div>
      {showPagePreview ? <SectionContextPreview section={section} scope={scope} imageUrl={imageUrl} /> : null}
      {cropFile ? (
        <ImageCropEditor
          file={cropFile}
          returnFocusRef={uploadRef}
          aspect={cropAspect}
          title={t("adjust", { name: label })}
          hint={t("cropHint", { name: section.heading_en })}
          onConfirm={async (framedFile) => {
            setCropFile(null);
            await onUpload(framedFile);
            uploadRef.current?.focus();
          }}
          onCancel={() => setCropFile(null)}
        />
      ) : null}
    </article>
  );
}

function AboutItemMediaCard({
  section,
  item,
  fallbackUrl,
  busy,
  disabled,
  onSaveText,
  onUpload,
  onClear,
}: {
  section: AboutSectionAdmin;
  item: AboutItemAdmin;
  fallbackUrl: string | null;
  busy: boolean;
  disabled: boolean;
  onSaveText: (draft: CollectionItemTextDraft) => Promise<AboutItemAdmin | undefined>;
  onUpload: (file: File) => Promise<unknown>;
  onClear: () => void;
}) {
  const t = useTranslations("admin.contentMedia");
  const imageUrl = resolveMediaUrl(item.image || fallbackUrl);
  const isCustom = Boolean(item.image);
  const [showPagePreview, setShowPagePreview] = useState(false);
  const [cropFile, setCropFile] = useState<File | null>(null);
  const uploadRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<CollectionItemTextDraft>(() => textDraftFromItem(item));
  const label = t("collectionCard", { name: item.title_en });
  const titleIsEmpty = draft.title_en.trim().length === 0;
  const translationGaps = siteMediaItemTranslationGaps(section.slug, item.id, draft, [t("gapName"), t("gapDescription")]);

  async function saveText() {
    const submitted = { ...draft };
    const updated = await onSaveText(normalizeTextDraft(submitted));
    if (!updated) return;
    const saved = textDraftFromItem(updated);
    setDraft((current) => ({
      title_en: current.title_en === submitted.title_en ? saved.title_en : current.title_en,
      title_bg: current.title_bg === submitted.title_bg ? saved.title_bg : current.title_bg,
      text_en: current.text_en === submitted.text_en ? saved.text_en : current.text_en,
      text_bg: current.text_bg === submitted.text_bg ? saved.text_bg : current.text_bg,
      link_href: current.link_href === submitted.link_href ? saved.link_href : current.link_href,
    }));
  }

  return (
    <article className="rounded-brand border border-champagne-beige bg-cream p-4 shadow-sm">
      <div className="grid gap-4 sm:grid-cols-[9rem_1fr]">
        <div className="relative aspect-[4/5] overflow-hidden rounded-brand border border-champagne-beige bg-warm-ivory">
          {imageUrl ? (
            <Image src={imageUrl} alt="" fill sizes="144px" className="object-cover" />
          ) : (
            <div className="flex h-full w-full items-center justify-center px-3 text-center text-xs text-soft-brown">{t("noImage")}</div>
          )}
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="font-heading text-xl text-charcoal">{label}</h2>
              <p className="mt-1 font-mono text-xs text-soft-brown">atelier/{section.slug}/items/{item.id}</p>
            </div>
            <span className="rounded-brand bg-warm-ivory px-2 py-1 text-xs font-medium text-soft-brown">
              {isCustom ? t("custom") : fallbackUrl ? t("usesFallback") : t("empty")}
            </span>
            <AdminTranslationGapButton gaps={translationGaps} label={t("translationGaps", { name: label })} />
          </div>
          <p className="mt-3 text-sm leading-6 text-soft-brown">{t("cardDescription")}</p>
          <div className="mt-4 grid gap-3 lg:grid-cols-2">
            <fieldset className="min-w-0 space-y-3">
              <legend className="mb-2 text-sm font-semibold text-soft-brown">{t("english")}</legend>
              <TextField id={siteMediaItemFieldId(section.slug, item.id, "title-en")} label={t("nameEn")} value={draft.title_en} onChange={(value) => setDraft((current) => ({ ...current, title_en: value }))} />
              <TextArea id={siteMediaItemFieldId(section.slug, item.id, "text-en")} label={t("descriptionEn")} value={draft.text_en ?? ""} onChange={(value) => setDraft((current) => ({ ...current, text_en: value || null }))} />
            </fieldset>
            <fieldset className="min-w-0 space-y-3">
              <legend className="mb-2 text-sm font-semibold text-soft-brown">{t("bulgarian")}</legend>
              <TextField id={siteMediaItemFieldId(section.slug, item.id, "title-bg")} label={t("nameBg")} missing={isMissingTranslation(draft.title_en, draft.title_bg)} value={draft.title_bg ?? ""} onChange={(value) => setDraft((current) => ({ ...current, title_bg: value || null }))} />
              <TextArea id={siteMediaItemFieldId(section.slug, item.id, "text-bg")} label={t("descriptionBg")} missing={isMissingTranslation(draft.text_en, draft.text_bg)} value={draft.text_bg ?? ""} onChange={(value) => setDraft((current) => ({ ...current, text_bg: value || null }))} />
            </fieldset>
            <TextField id={siteMediaItemFieldId(section.slug, item.id, "link")} label={t("link")} value={draft.link_href ?? ""} onChange={(value) => setDraft((current) => ({ ...current, link_href: value || null }))} />
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              isLoading={busy}
              disabled={disabled || titleIsEmpty}
              onClick={saveText}
            >{t("saveText")}</Button>
            <label className="inline-flex min-h-10 cursor-pointer items-center rounded-brand border border-champagne-beige px-3 text-sm text-soft-brown hover:bg-champagne-beige/40">
              {t("upload")}
              <input
                ref={uploadRef}
                type="file"
                aria-label={t("uploadNamed", { name: label })}
                accept="image/jpeg,image/png"
                className="sr-only"
                disabled={disabled}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) setCropFile(file);
                  event.target.value = "";
                }}
              />
            </label>
            <Button type="button" variant="secondary" size="sm" onClick={() => setShowPagePreview((current) => !current)}>
              {showPagePreview ? t("hidePreview") : t("preview")}
            </Button>
            {busy ? <span className="text-sm text-soft-brown">{t("saving")}</span> : null}
            {isCustom ? <DeleteIconButton label={t("clear", { name: label })} disabled={disabled} onClick={onClear} /> : null}
          </div>
        </div>
      </div>
      {showPagePreview ? <CollectionItemPreview item={item} imageUrl={imageUrl} /> : null}
      {cropFile ? (
        <ImageCropEditor
          file={cropFile}
          returnFocusRef={uploadRef}
          aspect={4 / 3}
          title={t("adjust", { name: label })}
          hint={t("cardCropHint")}
          onConfirm={async (framedFile) => {
            setCropFile(null);
            await onUpload(framedFile);
            uploadRef.current?.focus();
          }}
          onCancel={() => setCropFile(null)}
        />
      ) : null}
    </article>
  );
}

function textDraftFromItem(item: AboutItemAdmin): CollectionItemTextDraft {
  return {
    title_en: item.title_en,
    title_bg: item.title_bg,
    text_en: item.text_en,
    text_bg: item.text_bg,
    link_href: item.link_href,
  };
}

function normalizeTextDraft(draft: CollectionItemTextDraft): CollectionItemTextDraft {
  return {
    title_en: draft.title_en.trim(),
    title_bg: draft.title_bg?.trim() || null,
    text_en: draft.text_en?.trim() || null,
    text_bg: draft.text_bg?.trim() || null,
    link_href: draft.link_href?.trim() || null,
  };
}

function siteMediaItemTranslationGaps(sectionSlug: string, itemId: number, draft: CollectionItemTextDraft, labels: [string, string]): AdminTranslationGap[] {
  const fields: Array<[string, string, string | null | undefined, string | null | undefined]> = [
    ["title-bg", labels[0], draft.title_en, draft.title_bg],
    ["text-bg", labels[1], draft.text_en, draft.text_bg],
  ];
  return fields
    .filter(([, , en, bg]) => isMissingTranslation(en, bg))
    .map(([field, label]) => ({ id: `site-media-${sectionSlug}-${itemId}-${field}`, label, fieldId: siteMediaItemFieldId(sectionSlug, itemId, field) }));
}

function siteMediaItemFieldId(sectionSlug: string, itemId: number, field: string) {
  return `site-media-${sectionSlug}-item-${itemId}-${field}`;
}

function TextField({ id, label, missing = false, value, onChange }: { id?: string; label: string; missing?: boolean; value: string; onChange: (value: string) => void }) {
  return (
    <label className="block text-sm font-medium text-charcoal">
      {label}<MissingBgLabel show={missing} />
      <input
        id={id}
        className="mt-1 w-full rounded-brand border border-champagne-beige bg-warm-ivory px-3 py-2 text-sm text-charcoal focus:border-muted-gold focus:outline-none"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

function TextArea({ id, label, missing = false, value, onChange }: { id?: string; label: string; missing?: boolean; value: string; onChange: (value: string) => void }) {
  return (
    <label className="block text-sm font-medium text-charcoal lg:col-span-2">
      {label}<MissingBgLabel show={missing} />
      <textarea
        id={id}
        className="mt-1 min-h-24 w-full rounded-brand border border-champagne-beige bg-warm-ivory px-3 py-2 text-sm leading-6 text-charcoal focus:border-muted-gold focus:outline-none"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

function fallbackUrlForAboutSection(section: AboutSectionAdmin, assets: SiteMediaAssetAdmin[]) {
  const fallbackKey = ABOUT_FALLBACK_KEYS[section.slug];
  if (!fallbackKey) return null;
  return assets.find((asset) => asset.key === fallbackKey)?.effective_url ?? null;
}

function fallbackUrlForHomeSection(section: HomeSectionAdmin, assets: SiteMediaAssetAdmin[]) {
  const fallbackKey = HOME_FALLBACK_KEYS[section.slug] ?? (section.type === "text_image" ? "home_text_image_fallback" : undefined);
  if (!fallbackKey) return null;
  return assets.find((asset) => asset.key === fallbackKey)?.effective_url ?? null;
}

function cropAspectForSection(section: AboutSectionAdmin | HomeSectionAdmin) {
  if (section.type === "hero") return 16 / 9;
  if (section.type === "collections") return 4 / 3;
  return 4 / 5;
}

function descriptionKeyForSection(section: AboutSectionAdmin | HomeSectionAdmin, scope: "atelier" | "home") {
  if (scope === "home") {
    if (section.type === "hero") {
      return "homeHeroDescription";
    }
    if (section.type === "collections") {
      return "homeCollectionsDescription";
    }
    return "homeStoryDescription";
  }
  if (section.type === "hero") {
    return "atelierHeroDescription";
  }
  if (section.type === "collections") {
    return "atelierCollectionsDescription";
  }
  return "atelierStoryDescription";
}

function cropAspectForSiteMedia(key: SiteMediaAssetAdmin["key"]) {
  switch (key) {
    case "home_hero":
    case "home_hero_fallback":
    case "home_text_image_fallback":
    case "atelier_hero_fallback":
    case "page_background":
      return 16 / 9;
    case "home_collections_fallback":
    case "atelier_collections_fallback":
      return 4 / 3;
    default:
      return 4 / 5;
  }
}

function PageContextPreview({ asset, imageUrl }: { asset: SiteMediaAssetAdmin; imageUrl: string | null }) {
  if (asset.key === "page_background") return <BackgroundPreview imageUrl={imageUrl} />;
  if (asset.key === "error_page_image") return <ErrorPagePreview imageUrl={imageUrl} />;
  if (asset.key === "home_hero" || asset.key === "home_hero_fallback") {
    return <HomeHeroPreview imageUrl={imageUrl} />;
  }
  if (asset.key === "atelier_hero_fallback") return <AtelierHeroPreview imageUrl={imageUrl} />;
  if (asset.key === "atelier_collections_fallback") return <AtelierCollectionsPreview imageUrl={imageUrl} />;
  return <AtelierTextImagePreview imageUrl={imageUrl} />;
}

function SectionContextPreview({ section, scope, imageUrl }: { section: AboutSectionAdmin | HomeSectionAdmin; scope: "atelier" | "home"; imageUrl: string | null }) {
  if (scope === "home" && section.type === "hero") return <HomeHeroPreview imageUrl={imageUrl} />;
  if (section.type === "hero") return <AtelierHeroPreview imageUrl={imageUrl} />;
  if (section.type === "collections") return <AtelierCollectionsPreview imageUrl={imageUrl} />;
  return <AtelierTextImagePreview imageUrl={imageUrl} />;
}

function CollectionItemPreview({ item, imageUrl }: { item: AboutItemAdmin; imageUrl: string | null }) {
  const locale = useLocale();
  const title = locale === "bg" ? item.title_bg || item.title_en : item.title_en;
  const text = locale === "bg" ? item.text_bg || item.text_en : item.text_en;
  if (!imageUrl) return <PreviewShell><EmptyPreview /></PreviewShell>;
  return (
    <PreviewShell>
      <div className="max-w-sm rounded-brand bg-page p-5">
        <article className="overflow-hidden rounded-brand bg-warm-ivory shadow-sm">
          <div className="aspect-[4/3] bg-cover bg-center" style={imageStyle(imageUrl)} />
          <div className="p-4">
            <h3 className="font-heading text-2xl text-charcoal">{title}</h3>
            {text ? <p className="mt-2 text-sm leading-6 text-soft-brown">{text}</p> : null}
          </div>
        </article>
      </div>
    </PreviewShell>
  );
}

function imageStyle(imageUrl: string | null): CSSProperties | undefined {
  return imageUrl ? { backgroundImage: `url("${imageUrl}")` } : undefined;
}

function EmptyPreview() {
  const t = useTranslations("admin.contentMedia");
  return (
    <div className="flex min-h-48 items-center justify-center rounded-brand border border-dashed border-champagne-beige bg-warm-ivory px-4 text-center text-sm text-soft-brown">{t("emptyPreview")}</div>
  );
}

function HomeHeroPreview({ imageUrl }: { imageUrl: string | null }) {
  const t = useTranslations("admin.contentMedia");
  if (!imageUrl) return <PreviewShell><EmptyPreview /></PreviewShell>;
  return (
    <PreviewShell>
      <div className="relative min-h-72 overflow-hidden rounded-brand bg-page">
        <div className="absolute inset-0 bg-cover bg-center" style={imageStyle(imageUrl)} />
        <div className="absolute inset-0 bg-[linear-gradient(90deg,rgb(255_255_255/0.78)_0%,rgb(255_255_255/0.24)_48%,rgb(255_255_255/0.05)_100%)]" />
        <div className="relative z-10 flex min-h-72 max-w-lg flex-col justify-center p-8">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-soft-brown">{t("heroEyebrow")}</p>
          <h3 className="mt-3 font-heading text-5xl leading-none text-charcoal">Atelier Marie</h3>
          <p className="mt-4 max-w-sm text-sm leading-6 text-soft-brown">{t("heroCopy")}</p>
        </div>
      </div>
    </PreviewShell>
  );
}

function AtelierHeroPreview({ imageUrl }: { imageUrl: string | null }) {
  const t = useTranslations("admin.contentMedia");
  if (!imageUrl) return <PreviewShell><EmptyPreview /></PreviewShell>;
  return (
    <PreviewShell>
      <div className="relative min-h-72 overflow-hidden rounded-brand bg-charcoal text-warm-ivory">
        <div className="absolute inset-0 bg-cover bg-center opacity-55" style={imageStyle(imageUrl)} />
        <div className="absolute inset-0 bg-charcoal/35" />
        <div className="relative z-10 flex min-h-72 items-end p-8">
          <div className="max-w-xl">
            <h3 className="font-heading text-5xl leading-none text-warm-ivory">The Atelier Marie</h3>
            <p className="mt-4 text-base leading-7 text-cream">{t("atelierPreviewCopy")}</p>
          </div>
        </div>
      </div>
    </PreviewShell>
  );
}

function AtelierTextImagePreview({ imageUrl }: { imageUrl: string | null }) {
  const t = useTranslations("admin.contentMedia");
  if (!imageUrl) return <PreviewShell><EmptyPreview /></PreviewShell>;
  return (
    <PreviewShell>
      <div className="grid gap-5 rounded-brand bg-page p-5 md:grid-cols-[0.8fr_1fr] md:items-center">
        <div className="aspect-[4/5] rounded-brand bg-cover bg-center shadow-sm" style={imageStyle(imageUrl)} />
        <div>
          <div className="mb-4 h-0.5 w-14 bg-muted-gold" />
          <h3 className="font-heading text-4xl text-charcoal">{t("storyTitle")}</h3>
          <p className="mt-4 text-sm leading-7 text-soft-brown">{t("storyPreviewCopy")}</p>
        </div>
      </div>
    </PreviewShell>
  );
}

function AtelierCollectionsPreview({ imageUrl }: { imageUrl: string | null }) {
  const t = useTranslations("admin.contentMedia");
  if (!imageUrl) return <PreviewShell><EmptyPreview /></PreviewShell>;
  return (
    <PreviewShell>
      <div className="grid gap-4 rounded-brand bg-page p-5 md:grid-cols-3">
        {[t("floral"), t("sculptural"), t("customCollection")].map((title) => (
          <article key={title} className="overflow-hidden rounded-brand bg-warm-ivory shadow-sm">
            <div className="aspect-[4/3] bg-cover bg-center" style={imageStyle(imageUrl)} />
            <div className="p-4">
              <h3 className="font-heading text-2xl text-charcoal">{title}</h3>
              <p className="mt-2 text-sm leading-6 text-soft-brown">{t("cardPreview")}</p>
            </div>
          </article>
        ))}
      </div>
    </PreviewShell>
  );
}

function ErrorPagePreview({ imageUrl }: { imageUrl: string | null }) {
  const t = useTranslations("admin.contentMedia");
  if (!imageUrl) return <PreviewShell><EmptyPreview /></PreviewShell>;
  return (
    <PreviewShell>
      <div className="grid gap-5 rounded-brand bg-page p-5 md:grid-cols-[1fr_0.7fr] md:items-center">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-soft-brown">Atelier Marie</p>
          <h3 className="mt-3 font-heading text-5xl text-charcoal">{t("notFound")}</h3>
          <p className="mt-4 text-sm leading-7 text-soft-brown">{t("errorPreviewCopy")}</p>
        </div>
        <div className="aspect-[4/5] rounded-brand bg-cover bg-center shadow-xl" style={imageStyle(imageUrl)} />
      </div>
    </PreviewShell>
  );
}

function BackgroundPreview({ imageUrl }: { imageUrl: string | null }) {
  const t = useTranslations("admin.contentMedia");
  if (!imageUrl) return <PreviewShell><EmptyPreview /></PreviewShell>;
  return (
    <PreviewShell>
      <div
        className="rounded-brand p-6"
        style={{
          backgroundImage: `linear-gradient(115deg,rgb(249_248_245/0.72),rgb(255_255_255/0.74),rgb(240_204_208/0.26)),url("${imageUrl}")`,
          backgroundPosition: "center top",
          backgroundSize: "cover",
        }}
      >
        <div className="max-w-md rounded-brand bg-white/78 p-5 shadow-sm ring-1 ring-champagne-beige/60">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-soft-brown">{t("storePage")}</p>
          <h3 className="mt-3 font-heading text-4xl text-charcoal">{t("softSurface")}</h3>
          <p className="mt-3 text-sm leading-6 text-soft-brown">{t("backgroundPreviewCopy")}</p>
        </div>
      </div>
    </PreviewShell>
  );
}

function PreviewShell({ children }: { children: ReactNode }) {
  const t = useTranslations("admin.contentMedia");
  return (
    <div className="mt-4 rounded-brand border border-champagne-beige bg-warm-ivory/70 p-3">
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-soft-brown">{t("pagePreview")}</p>
      {children}
    </div>
  );
}
