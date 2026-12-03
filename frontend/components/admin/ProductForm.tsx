"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import { Button } from "@/components/ui/Button";
import { DeleteIconButton } from "@/components/ui/DeleteIconButton";
import { FormErrorSummary } from "@/components/ui/FormErrorSummary";
import { Input } from "@/components/ui/Input";
import { AdminFieldLabel } from "@/components/admin/AdminFieldLabel";
import { AdminInfoPopover } from "@/components/admin/AdminInfoPopover";
import { AdminTranslationGapButton, MissingBgLabel, isMissingTranslation, type AdminTranslationGap } from "@/components/admin/AdminTranslationGaps";
import { ApiError } from "@/lib/api-client";
import { resolveMediaUrl } from "@/lib/media";
import { getAdminTaxonomy, importProductImage } from "@/lib/api";
import { cn, formatPrice } from "@/lib/utils";
import type { AdminProductResponse, AdminTaxonomyTerm, ProductImage } from "@/lib/types";
import { useLocalizedError } from "@/lib/useLocalizedError";
import { ImageCropEditor } from "@/components/admin/ImageCropEditor";

interface ProductFormProps {
  product?: AdminProductResponse;
  onSubmit: (data: ProductFormData) => Promise<void>;
  submitLabel: string;
}

export interface ProductFormData {
  id: string;
  name_en: string;
  name_bg: string;
  description_en: string;
  description_bg: string;
  safety_warnings_en: string;
  safety_warnings_bg: string;
  care_instructions_en: string;
  care_instructions_bg: string;
  materials: string;
  days_to_craft: number | null;
  price_cents: number;
  product_type: string;
  category: string;
  labels: string[];
  image_files: File[];
  video_file: File | null;
  delete_video: boolean;
  video_sort_order: number;
  ordered_image_ids: string[];
  deleted_image_ids: string[];
  primary_image_id: string | null;
  stock: number;
  weight_grams: number;
  is_active: boolean;
  is_featured: boolean;
  // Discount (percent 1–99 or null; datetimes are timezone-aware UTC ISO strings).
  discount_percent: number | null;
  discount_starts_at: string | null;
  discount_ends_at: string | null;
}

const MB = 1024 * 1024;
const MAX_IMAGE_SIZE = 25 * MB;
const LARGE_IMAGE_WARNING_SIZE = 15 * MB;
const MAX_VIDEO_SIZE = 200 * MB;
const MAX_SAFETY_TEXT_LENGTH = 2000;

// Mirrors the backend MAX_WEIGHT_GRAMS bound (app/models/products.py).
const MAX_WEIGHT_GRAMS = 100_000;

/** Format a Date into a `datetime-local` input value (browser-local time). */
function toDatetimeLocal(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

/** Stored UTC text (`YYYY-MM-DD HH:MM:SS`) → `datetime-local` value in local time. */
function storedUtcToLocalInput(utc: string | null): string {
  if (!utc) return "";
  const d = new Date(utc.replace(" ", "T") + "Z");
  return isNaN(d.getTime()) ? "" : toDatetimeLocal(d);
}

/** `datetime-local` value (local time) → timezone-aware UTC ISO string, or null. */
function localInputToUtcIso(local: string): string | null {
  if (!local) return null;
  const d = new Date(local);
  return isNaN(d.getTime()) ? null : d.toISOString();
}

export function ProductForm({ product, onSubmit, submitLabel }: ProductFormProps) {
  const t = useTranslations("admin");
  const tCommon = useTranslations("common");
  const getLocalizedError = useLocalizedError();
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const [validationActive, setValidationActive] = useState(false);
  const [focusRequest, setFocusRequest] = useState(0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [images, setImages] = useState<ProductImage[]>(product?.images ?? []);
  const [deletedImageIds, setDeletedImageIds] = useState<string[]>([]);
  const [videoDeleted, setVideoDeleted] = useState(false);
  const [pendingImageFiles, setPendingImageFiles] = useState<File[] | null>(null);
  // Files selected for upload but not yet framed. The editor processes the head
  // of the queue; framed results accumulate until the queue drains, then run
  // through the existing size-warning/commit flow.
  const [cropQueue, setCropQueue] = useState<File[]>([]);
  const [croppedFiles, setCroppedFiles] = useState<File[]>([]);
  const [importImageUrl, setImportImageUrl] = useState("");
  const [importThumbnailUrl, setImportThumbnailUrl] = useState("");
  const [importZoomUrl, setImportZoomUrl] = useState("");
  const [importError, setImportError] = useState<string | null>(null);
  const [isImportingImage, setIsImportingImage] = useState(false);
  const largeImageDialogRef = useRef<HTMLDivElement>(null);
  const largeImageCancelRef = useRef<HTMLButtonElement>(null);

  // Local string state for price input to avoid cursor jumping
  const [priceDisplay, setPriceDisplay] = useState(
    product?.price_cents ? (product.price_cents / 100).toFixed(2) : ""
  );

  // Discount inputs — kept as local UI state; datetime pickers show local time
  // and are converted to timezone-aware UTC on submit.
  const [discountPercent, setDiscountPercent] = useState(
    product?.discount_percent != null ? String(product.discount_percent) : ""
  );
  const [discountStart, setDiscountStart] = useState(
    storedUtcToLocalInput(product?.discount_starts_at ?? null)
  );
  const [discountEnd, setDiscountEnd] = useState(
    storedUtcToLocalInput(product?.discount_ends_at ?? null)
  );

  // Local string state for weight so the field can be cleared / edited freely;
  // normalized and clamped on blur.
  const [weightDisplay, setWeightDisplay] = useState(
    String(product?.weight_grams ?? 300)
  );

  const [formData, setFormData] = useState<ProductFormData>({
    id: product?.id ?? "",
    name_en: product?.name_en ?? "",
    name_bg: product?.name_bg ?? "",
    description_en: product?.description_en ?? "",
    description_bg: product?.description_bg ?? "",
    safety_warnings_en: product?.safety_warnings_en ?? "",
    safety_warnings_bg: product?.safety_warnings_bg ?? "",
    care_instructions_en: product?.care_instructions_en ?? "",
    care_instructions_bg: product?.care_instructions_bg ?? "",
    materials: product?.materials ?? "",
    days_to_craft: product?.days_to_craft ?? null,
    price_cents: product?.price_cents ?? 0,
    product_type: product?.product_type ?? "",
    category: product?.category ?? "",
    labels: product?.labels ?? [],
    image_files: [],
    video_file: null,
    delete_video: false,
    video_sort_order: product?.video?.sort_order ?? 0,
    ordered_image_ids: (product?.images ?? []).map((image) => image.id),
    deleted_image_ids: [],
    primary_image_id: product?.images.find((image) => image.is_primary)?.id ?? null,
    stock: product?.stock ?? 0,
    weight_grams: product?.weight_grams ?? 300,
    is_active: product?.is_active ?? true,
    is_featured: product?.is_featured ?? false,
    discount_percent: product?.discount_percent ?? null,
    discount_starts_at: product?.discount_starts_at ?? null,
    discount_ends_at: product?.discount_ends_at ?? null,
  });

  // Managed taxonomy, fetched from the API (no hardcoded lists).
  const [productTypes, setProductTypes] = useState<AdminTaxonomyTerm[]>([]);
  const [categories, setCategories] = useState<AdminTaxonomyTerm[]>([]);
  const [labelTerms, setLabelTerms] = useState<AdminTaxonomyTerm[]>([]);

  useEffect(() => {
    Promise.all([
      getAdminTaxonomy("product-types"),
      getAdminTaxonomy("categories"),
      getAdminTaxonomy("labels"),
    ])
      .then(([types, cats, labels]) => {
        setProductTypes(types);
        setCategories(cats);
        setLabelTerms(labels);
      })
      .catch(() => setError(t("taxonomy.loadError")));
    // Load taxonomy once on mount; `t` is read only for the error message and
    // must not re-trigger the fetch if its identity changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /**
   * Options for a single-select: active terms, plus the product's current term
   * even if it has been retired (so edits preserve it). Other inactive terms
   * are not assignable.
   */
  function selectOptions(terms: AdminTaxonomyTerm[], current: string) {
    const options = terms.filter((term) => term.is_active);
    const currentTerm = terms.find((term) => term.slug === current);
    if (currentTerm && !currentTerm.is_active) options.push(currentTerm);
    return options;
  }

  // Labels: active labels plus any currently-assigned retired labels.
  const labelOptions = [
    ...labelTerms.filter((term) => term.is_active),
    ...labelTerms.filter((term) => !term.is_active && formData.labels.includes(term.slug)),
  ];

  const translationStaleBg = product?.translation_stale_bg;
  const translationStaleEn = product?.translation_stale_en;
  const translationGaps = productTranslationGaps(formData);
  const ledgerManaged = product?.ledger_managed || product?.inventory_mode === "ledger_managed";

  useEffect(() => {
    if (!pendingImageFiles) return;

    const previousActiveElement = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    largeImageCancelRef.current?.focus();
    document.body.style.overflow = "hidden";

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setPendingImageFiles(null);
        return;
      }
      if (event.key !== "Tab") return;

      const dialog = largeImageDialogRef.current;
      if (!dialog) return;
      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      ));
      if (focusable.length === 0) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first || !last) return;
      // Re-capture focus if it has escaped the dialog (e.g. onto background content).
      if (!dialog.contains(document.activeElement)) {
        event.preventDefault();
        first.focus();
        return;
      }
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = "";
      previousActiveElement?.focus();
    };
  }, [pendingImageFiles]);

  function submissionSnapshot(): ProductFormData {
    return { ...formData, price_cents: Math.round(Number(priceDisplay) * 100), weight_grams: Number(weightDisplay) };
  }

  function validate(): Record<string, string> {
    const data = submissionSnapshot();
    const newErrors: Record<string, string> = {};
    const remainingImageCount = images.length + data.image_files.length;
    if (!data.name_en.trim()) newErrors.name_en = t("validation.nameEnRequired");
    if (!data.id.trim() && !product) newErrors.id = t("validation.idRequired");
    if (!product && data.id.trim() && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(data.id)) {
      newErrors.id = t("validation.idFormat");
    }
    if (!priceDisplay.trim() || !Number.isFinite(data.price_cents) || data.price_cents <= 0) newErrors.price_cents = t("validation.pricePositive");
    if (!data.product_type) newErrors.product_type = t("validation.productTypeRequired");
    if (data.stock < 0) newErrors.stock = t("validation.stockNonNegative");
    else if (!Number.isInteger(data.stock)) newErrors.stock = t("validation.numberConstraint");
    if (!Number.isInteger(data.weight_grams) || data.weight_grams < 1 || data.weight_grams > MAX_WEIGHT_GRAMS) {
      newErrors.weight_grams = t("validation.weightRange");
    }
    for (const field of [
      "safety_warnings_en",
      "safety_warnings_bg",
      "care_instructions_en",
      "care_instructions_bg",
    ] as const) {
      if (formData[field].length > MAX_SAFETY_TEXT_LENGTH) {
        newErrors[field] = t("validation.safetyTextTooLong");
      }
    }
    if (remainingImageCount > 6) {
      newErrors.image_files = t("validation.maxImages");
    }
    if (data.is_active && remainingImageCount === 0) {
      newErrors.image_files = t("validation.activeProductNeedsImage");
      newErrors.is_active = t("validation.activeProductNeedsImage");
    }
    for (const file of data.image_files) {
      const validType = ["image/jpeg", "image/png"].includes(file.type);
      if (!validType) newErrors.image_files = t("validation.imageType");
      if (file.size > MAX_IMAGE_SIZE) {
        newErrors.image_files = t("validation.imageSize");
      }
    }
    if (data.video_file) {
      if (!data.video_file.type.startsWith("video/")) {
        newErrors.video_file = t("validation.videoType");
      }
      if (data.video_file.size > MAX_VIDEO_SIZE) {
        newErrors.video_file = t("validation.videoSize");
      }
    }
    // Discount validation (client-side mirror of the server rules).
    const percentStr = discountPercent.trim();
    if (percentStr) {
      const percent = Number(percentStr);
      if (!Number.isInteger(percent) || percent < 1 || percent > 99) {
        newErrors.discount_percent = t("validation.discountPercentRange");
      }
      if (discountStart && discountEnd && new Date(discountStart) >= new Date(discountEnd)) {
        newErrors.discount_window = t("validation.discountWindowOrder");
      }
    } else if (discountStart || discountEnd) {
      newErrors.discount_percent = t("validation.discountPercentRequired");
    }
    if (data.days_to_craft !== null && (!Number.isInteger(data.days_to_craft) || data.days_to_craft < 1)) newErrors.days_to_craft = t("validation.numberConstraint");
    if (!Number.isInteger(data.video_sort_order) || data.video_sort_order < 0) newErrors.video_sort_order = t("validation.numberConstraint");
    for (const input of formRef.current?.querySelectorAll<HTMLInputElement>("input[data-validation-field]") ?? []) {
      const field = input.dataset.validationField!;
      if (!input.disabled && !input.validity.valid && !newErrors[field]) newErrors[field] = t("validation.numberConstraint");
    }
    return newErrors;
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (pendingImageFiles || cropQueue.length > 0) return;
    const nextErrors = validate();
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) {
      setValidationActive(true);
      setFocusRequest((request) => request + 1);
      return;
    }

    setIsSubmitting(true);
    setError(null);
    try {
      // Leaving percent empty clears the discount and both bounds together.
      const percentStr = discountPercent.trim();
      const discountFields = !percentStr
        ? { discount_percent: null, discount_starts_at: null, discount_ends_at: null }
        : {
            discount_percent: Number(percentStr),
            discount_starts_at: localInputToUtcIso(discountStart),
            discount_ends_at: localInputToUtcIso(discountEnd),
          };
      await onSubmit({ ...submissionSnapshot(), ...discountFields });
      const successParam = product ? "updated" : "created";
      router.push(`/admin/products?success=${successParam}`);
    } catch (err) {
      setError(err instanceof ApiError ? getLocalizedError(err.code) : t("errors.saveProduct"));
    } finally {
      setIsSubmitting(false);
    }
  }

  function updateField<K extends keyof ProductFormData>(
    field: K,
    value: ProductFormData[K]
  ) {
    setFormData((prev) => ({ ...prev, [field]: value }));
  }

  useEffect(() => {
    if (validationActive) setErrors(validate());
    // Revalidate after edits without requesting focus again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [validationActive, formData, priceDisplay, weightDisplay, discountPercent, discountStart, discountEnd, images]);

  function syncImages(nextImages: ProductImage[], nextDeleted = deletedImageIds) {
    const normalizedImages = nextImages.some((image) => image.is_primary)
      ? nextImages
      : nextImages.map((image, index) => ({ ...image, is_primary: index === 0 }));
    setImages(normalizedImages);
    setFormData((prev) => ({
      ...prev,
      ordered_image_ids: normalizedImages.map((image) => image.id),
      deleted_image_ids: nextDeleted,
      primary_image_id:
        normalizedImages.find((image) => image.is_primary)?.id ?? normalizedImages[0]?.id ?? null,
    }));
  }

  function previewUrl(url: string): string {
    return resolveMediaUrl(url) ?? url;
  }

  function formatFileSizeMb(bytes: number): string {
    return (bytes / MB).toFixed(1);
  }

  function moveImage(index: number, direction: -1 | 1) {
    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= images.length) return;
    const nextImages = [...images];
    const [image] = nextImages.splice(index, 1);
    if (!image) return;
    nextImages.splice(nextIndex, 0, image);
    syncImages(nextImages.map((item, sort_order) => ({ ...item, sort_order })));
  }

  function removeImage(imageId: string) {
    const nextDeleted = [...deletedImageIds, imageId];
    setDeletedImageIds(nextDeleted);
    syncImages(images.filter((image) => image.id !== imageId), nextDeleted);
  }

  function setPrimaryImage(imageId: string) {
    syncImages(images.map((image) => ({ ...image, is_primary: image.id === imageId })));
  }

  async function handleImportExistingImage() {
    if (!product) return;
    if (images.length + formData.image_files.length >= 6) {
      setImportError(t("validation.maxImages"));
      return;
    }

    setImportError(null);
    setIsImportingImage(true);
    try {
      const image = await importProductImage(product.id, {
        image_url: importImageUrl,
        thumbnail_url: importThumbnailUrl,
        zoom_url: importZoomUrl.trim() || null,
      });
      syncImages([...images, image]);
      setImportImageUrl("");
      setImportThumbnailUrl("");
      setImportZoomUrl("");
    } catch (err) {
      setImportError(
        err instanceof ApiError ? getLocalizedError(err.code) : t("errors.importImage")
      );
    } finally {
      setIsImportingImage(false);
    }
  }

  function commitFiles(files: File[]) {
    updateField("image_files", [...formData.image_files, ...files].slice(0, 6 - images.length));
  }

  function addFiles(files: FileList | null) {
    if (!files) return;
    const availableSlots = 6 - images.length - formData.image_files.length;
    const selectedFiles = Array.from(files).slice(0, availableSlots);
    if (selectedFiles.length === 0) return;

    // Reject oversized originals up front, before opening the editor.
    if (selectedFiles.some((file) => file.size > MAX_IMAGE_SIZE)) {
      setErrors((prev) => ({ ...prev, image_files: t("validation.imageSize") }));
      return;
    }

    // Open the crop/rotate/zoom editor for each file. The framed results are
    // size-checked and committed after the queue drains (finalizeCroppedFiles).
    setCroppedFiles([]);
    setCropQueue(selectedFiles);
  }

  /** Framed files done — apply the existing size-warning / commit pipeline. */
  function finalizeCroppedFiles(files: File[]) {
    setCropQueue([]);
    setCroppedFiles([]);
    if (files.length === 0) return;
    if (files.some((file) => file.size > MAX_IMAGE_SIZE)) {
      setErrors((prev) => ({ ...prev, image_files: t("validation.imageSize") }));
      return;
    }
    if (files.some((file) => file.size >= LARGE_IMAGE_WARNING_SIZE)) {
      setPendingImageFiles(files);
      return;
    }
    commitFiles(files);
  }

  function handleCropConfirm(framed: File) {
    const nextCropped = [...croppedFiles, framed];
    const remaining = cropQueue.slice(1);
    if (remaining.length === 0) {
      finalizeCroppedFiles(nextCropped);
    } else {
      setCroppedFiles(nextCropped);
      setCropQueue(remaining);
    }
  }

  function handleCropCancel() {
    const remaining = cropQueue.slice(1);
    if (remaining.length === 0) {
      finalizeCroppedFiles(croppedFiles);
    } else {
      setCropQueue(remaining);
    }
  }

  function setVideoFile(file: File | null) {
    updateField("video_file", file);
    if (file) {
      setVideoDeleted(false);
      updateField("delete_video", false);
    }
  }

  function markVideoDeleted() {
    setVideoDeleted(true);
    updateField("delete_video", true);
    updateField("video_file", null);
  }

  const pendingLargestImageSize = pendingImageFiles
    ? Math.max(...pendingImageFiles.map((file) => file.size))
    : 0;

  const percentNum = Number(discountPercent);
  const showDiscountPreview =
    discountPercent.trim() !== "" &&
    Number.isInteger(percentNum) &&
    percentNum >= 1 &&
    percentNum <= 99 &&
    formData.price_cents > 0;
  const discountPreviewCents = showDiscountPreview
    ? Math.max(1, Math.floor((formData.price_cents * (100 - percentNum) + 50) / 100))
    : 0;
  const summaryFields = [
    ["id", "productId", "id"],
    ["name_en", "nameEn", "name_en"],
    ["safety_warnings_en", "safetyWarningsEn", "safety_warnings_en"],
    ["safety_warnings_bg", "safetyWarningsBg", "safety_warnings_bg"],
    ["care_instructions_en", "careInstructionsEn", "care_instructions_en"],
    ["care_instructions_bg", "careInstructionsBg", "care_instructions_bg"],
    ["product_type", "productType", "product_type"],
    ["video_sort_order", "video.sortOrder", "video_sort_order"],
    ["video_file", "video.title", "video_file"],
    ["price_cents", "priceEur", "price_cents"],
    ["stock", "stock", "stock"],
    ["weight_grams", "weightGrams", "weight_grams"],
    ["image_files", "productImage", "product-images-group"],
    ["days_to_craft", "daysToCraft", "days_to_craft"],
    ["discount_percent", "discount.percent", "discount_percent"],
    ["discount_window", "discount.startsAt", "discount_starts_at"]
  ] as const;
  const fieldInfo = (content: string, fieldLabel: string) => <AdminInfoPopover content={content} fieldLabel={fieldLabel} />;

  return (
    <form ref={formRef} noValidate onSubmit={handleSubmit} className="space-y-6">
      <FormErrorSummary focusRequest={focusRequest} items={summaryFields.flatMap(([field, label, targetId]) => errors[field] ? [{ id: field, label: t(label), message: errors[field], targetId }] : [])} />
      {error && (
        <div role="alert" className="rounded-brand border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-brand border border-champagne-beige bg-warm-ivory px-4 py-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-gold">Translation gaps</p>
          <p className="mt-0.5 text-sm text-soft-brown">Bulgarian product fields missing while English is filled.</p>
        </div>
        <AdminTranslationGapButton gaps={translationGaps} label="Product translation gaps" />
      </div>

      {/* Product ID (only on create) */}
      {!product && (
        <Input
          id="id" label={t("productId")}
          labelExtra={fieldInfo(t("fieldHelp.productId"), t("productId"))}
          placeholder={t("productIdPlaceholder")}
          value={formData.id}
          onChange={(e) => updateField("id", e.target.value)}
          error={errors.id}
        />
      )}

      {/* Dual-language name fields */}
      <div className="grid gap-6 sm:grid-cols-2">
        <div className="relative">
          <Input
            id="name_en" label={t("nameEn")}
            labelExtra={fieldInfo(t("fieldHelp.nameEn"), t("nameEn"))}
            placeholder={t("nameEnPlaceholder")}
            value={formData.name_en}
            onChange={(e) => updateField("name_en", e.target.value)}
            error={errors.name_en}
          />
          {translationStaleEn && (
            <span className="absolute top-0 right-0 text-xs bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded-brand" title={t("translationStale")}>
              ⚠️
            </span>
          )}
        </div>
        <div className="relative">
          <Input
            id="name_bg"
            label={t("nameBg")}
            labelExtra={<>{fieldInfo(t("fieldHelp.nameBg"), t("nameBg"))}<MissingBgLabel show={isMissingTranslation(formData.name_en, formData.name_bg)} /></>}
            placeholder={t("nameBgPlaceholder")}
            value={formData.name_bg}
            onChange={(e) => updateField("name_bg", e.target.value)}
          />
          {translationStaleBg && (
            <span className="absolute top-0 right-0 text-xs bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded-brand" title={t("translationStale")}>
              ⚠️
            </span>
          )}
        </div>
      </div>

      {/* Dual-language description fields */}
      <div className="grid gap-6 sm:grid-cols-2">
        <div className="relative">
          <AdminFieldLabel htmlFor="description_en" info={t("fieldHelp.descriptionEn")}>
            {t("descriptionEn")}
          </AdminFieldLabel>
          <textarea
            id="description_en"
            value={formData.description_en}
            onChange={(e) => updateField("description_en", e.target.value)}
            rows={4}
            className="w-full rounded-brand border border-champagne-beige bg-cream px-3 py-2 text-soft-brown placeholder:text-soft-brown/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-brown focus-visible:ring-offset-2"
            placeholder={t("descriptionEnPlaceholder")}
          />
          {translationStaleEn && (
            <span className="absolute top-0 right-0 text-xs bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded-brand" title={t("translationStale")}>
              ⚠️
            </span>
          )}
        </div>
        <div className="relative">
          <AdminFieldLabel htmlFor="description_bg" info={t("fieldHelp.descriptionBg")} extra={<MissingBgLabel show={isMissingTranslation(formData.description_en, formData.description_bg)} />}>
            {t("descriptionBg")}
          </AdminFieldLabel>
          <textarea
            id="description_bg"
            value={formData.description_bg}
            onChange={(e) => updateField("description_bg", e.target.value)}
            rows={4}
            className="w-full rounded-brand border border-champagne-beige bg-cream px-3 py-2 text-soft-brown placeholder:text-soft-brown/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-brown focus-visible:ring-offset-2"
            placeholder={t("descriptionBgPlaceholder")}
          />
          {translationStaleBg && (
            <span className="absolute top-0 right-0 text-xs bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded-brand" title={t("translationStale")}>
              ⚠️
            </span>
          )}
        </div>
      </div>

      <div className="space-y-4 rounded-brand border border-champagne-beige p-4">
        <div className="flex items-center gap-2">
          <h2 className="font-heading text-lg text-charcoal">{t("safetySectionTitle")}</h2>
          <AdminInfoPopover content={t("safetySectionHelp")} fieldLabel={t("safetySectionTitle")} />
        </div>
        <div className="grid gap-6 sm:grid-cols-2">
          <div>
            <AdminFieldLabel htmlFor="safety_warnings_en" info={t("fieldHelp.safetyWarnings")}>
              {t("safetyWarningsEn")}
            </AdminFieldLabel>
            <textarea
              id="safety_warnings_en"
              aria-invalid={errors.safety_warnings_en ? "true" : undefined}
              aria-describedby={errors.safety_warnings_en ? "safety_warnings_en-error" : undefined}
              value={formData.safety_warnings_en}
              onChange={(e) => updateField("safety_warnings_en", e.target.value)}
              rows={3}
              maxLength={MAX_SAFETY_TEXT_LENGTH}
              className="w-full rounded-brand border border-champagne-beige bg-cream px-3 py-2 text-soft-brown placeholder:text-soft-brown/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-brown focus-visible:ring-offset-2"
              placeholder={t("safetyWarningsEnPlaceholder")}
            />
            {errors.safety_warnings_en && <p id="safety_warnings_en-error" className="mt-1.5 text-sm text-red-700">{errors.safety_warnings_en}</p>}
          </div>
          <div>
            <AdminFieldLabel htmlFor="safety_warnings_bg" info={t("fieldHelp.safetyWarnings")} extra={<MissingBgLabel show={isMissingTranslation(formData.safety_warnings_en, formData.safety_warnings_bg)} />}>
              {t("safetyWarningsBg")}
            </AdminFieldLabel>
            <textarea
              id="safety_warnings_bg"
              aria-invalid={errors.safety_warnings_bg ? "true" : undefined}
              aria-describedby={errors.safety_warnings_bg ? "safety_warnings_bg-error" : undefined}
              value={formData.safety_warnings_bg}
              onChange={(e) => updateField("safety_warnings_bg", e.target.value)}
              rows={3}
              maxLength={MAX_SAFETY_TEXT_LENGTH}
              className="w-full rounded-brand border border-champagne-beige bg-cream px-3 py-2 text-soft-brown placeholder:text-soft-brown/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-brown focus-visible:ring-offset-2"
              placeholder={t("safetyWarningsBgPlaceholder")}
            />
            {errors.safety_warnings_bg && <p id="safety_warnings_bg-error" className="mt-1.5 text-sm text-red-700">{errors.safety_warnings_bg}</p>}
          </div>
          <div>
            <AdminFieldLabel htmlFor="care_instructions_en" info={t("fieldHelp.careInstructions")}>
              {t("careInstructionsEn")}
            </AdminFieldLabel>
            <textarea
              id="care_instructions_en"
              aria-invalid={errors.care_instructions_en ? "true" : undefined}
              aria-describedby={errors.care_instructions_en ? "care_instructions_en-error" : undefined}
              value={formData.care_instructions_en}
              onChange={(e) => updateField("care_instructions_en", e.target.value)}
              rows={3}
              maxLength={MAX_SAFETY_TEXT_LENGTH}
              className="w-full rounded-brand border border-champagne-beige bg-cream px-3 py-2 text-soft-brown placeholder:text-soft-brown/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-brown focus-visible:ring-offset-2"
              placeholder={t("careInstructionsEnPlaceholder")}
            />
            {errors.care_instructions_en && <p id="care_instructions_en-error" className="mt-1.5 text-sm text-red-700">{errors.care_instructions_en}</p>}
          </div>
          <div>
            <AdminFieldLabel htmlFor="care_instructions_bg" info={t("fieldHelp.careInstructions")} extra={<MissingBgLabel show={isMissingTranslation(formData.care_instructions_en, formData.care_instructions_bg)} />}>
              {t("careInstructionsBg")}
            </AdminFieldLabel>
            <textarea
              id="care_instructions_bg"
              aria-invalid={errors.care_instructions_bg ? "true" : undefined}
              aria-describedby={errors.care_instructions_bg ? "care_instructions_bg-error" : undefined}
              value={formData.care_instructions_bg}
              onChange={(e) => updateField("care_instructions_bg", e.target.value)}
              rows={3}
              maxLength={MAX_SAFETY_TEXT_LENGTH}
              className="w-full rounded-brand border border-champagne-beige bg-cream px-3 py-2 text-soft-brown placeholder:text-soft-brown/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-brown focus-visible:ring-offset-2"
              placeholder={t("careInstructionsBgPlaceholder")}
            />
            {errors.care_instructions_bg && <p id="care_instructions_bg-error" className="mt-1.5 text-sm text-red-700">{errors.care_instructions_bg}</p>}
          </div>
        </div>
      </div>

      {/* Other fields */}
      <div className="grid gap-6 sm:grid-cols-2">
        <div className="w-full">
          <AdminFieldLabel htmlFor="product_type" info={t("fieldHelp.productType")}>
            {t("productType")}
          </AdminFieldLabel>
          <select
            id="product_type"
              aria-invalid={errors.product_type ? "true" : undefined}
              aria-describedby={errors.product_type ? "product_type-error" : undefined}
            value={formData.product_type}
            onChange={(e) => updateField("product_type", e.target.value)}
            className="h-10 w-full rounded-brand border border-champagne-beige bg-cream px-3 text-soft-brown focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-brown focus-visible:ring-offset-2"
          >
            <option value="">{t("selectProductType")}</option>
            {selectOptions(productTypes, formData.product_type).map((term) => (
              <option key={term.slug} value={term.slug}>
                {term.name_en}
                {!term.is_active ? ` ${t("retiredSuffix")}` : ""}
              </option>
            ))}
          </select>
          {errors.product_type && (
            <p id="product_type-error" className="mt-1.5 text-sm text-red-700">{errors.product_type}</p>
          )}
        </div>
        <div className="w-full">
          <AdminFieldLabel htmlFor="category" info={t("fieldHelp.category")}>
            {t("category")}
          </AdminFieldLabel>
          <select
            id="category"
            value={formData.category}
            onChange={(e) => updateField("category", e.target.value)}
            className="h-10 w-full rounded-brand border border-champagne-beige bg-cream px-3 text-soft-brown focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-brown focus-visible:ring-offset-2"
          >
            <option value="">{t("noCategoryOption")}</option>
            {selectOptions(categories, formData.category).map((term) => (
              <option key={term.slug} value={term.slug}>
                {term.name_en}
                {!term.is_active ? ` ${t("retiredSuffix")}` : ""}
              </option>
            ))}
          </select>
        </div>
        <div className="sm:col-span-2">
          <AdminFieldLabel info={t("fieldHelp.labels")}>
            {t("labelsField")}
          </AdminFieldLabel>
          <div className="flex flex-wrap gap-2">
            {labelOptions.map((term) => {
              const checked = formData.labels.includes(term.slug);
              return (
                <label
                  key={term.slug}
                  className={cn(
                    "cursor-pointer rounded-pill px-3 py-1.5 text-sm focus-within:ring-2 focus-within:ring-soft-brown focus-within:ring-offset-2",
                    checked
                      ? "bg-muted-gold text-charcoal"
                      : "bg-champagne-beige/50 text-soft-brown hover:bg-champagne-beige"
                  )}
                >
                  <input
                    type="checkbox"
                    className="sr-only"
                    checked={checked}
                    onChange={(e) =>
                      updateField(
                        "labels",
                        e.target.checked
                          ? [...formData.labels, term.slug]
                          : formData.labels.filter((s) => s !== term.slug)
                      )
                    }
                  />
                  {term.name_en}
                  {!term.is_active ? ` ${t("retiredSuffix")}` : ""}
                </label>
              );
            })}
          </div>
        </div>
        <div className="sm:col-span-2 space-y-3 rounded-brand border border-champagne-beige p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-heading text-lg text-charcoal">{t("video.title")}</h2>
                <AdminInfoPopover content={t("fieldHelp.video")} fieldLabel={t("video.title")} />
              </div>
              {product?.video && !videoDeleted && (
                <p className="mt-1 text-xs text-soft-brown/70">
                  {t(`video.status.${product.video.status}`)}
                </p>
              )}
              {product?.video?.failure_reason && !videoDeleted && (
                <p className="mt-1 text-sm text-red-700">{product.video.failure_reason}</p>
              )}
            </div>
            {product?.video && !videoDeleted && (
              <DeleteIconButton
                label={tCommon("delete")}
                onClick={markVideoDeleted}
              />
            )}
          </div>
          {product?.video?.poster_url && !videoDeleted && (
            <div className="relative aspect-[4/5] w-32 overflow-hidden rounded-brand bg-cream">
              <Image
                src={previewUrl(product.video.poster_url)}
                alt=""
                fill
                sizes="128px"
                className="object-cover"
              />
            </div>
          )}
          <Input
            id="video_sort_order" data-validation-field="video_sort_order" label={t("video.sortOrder")}
            labelExtra={fieldInfo(t("fieldHelp.videoSortOrder"), t("video.sortOrder"))}
            type="number"
            min="0"
            step="1"
            value={String(formData.video_sort_order)}
            onChange={(e) => updateField("video_sort_order", Number(e.target.value))}
          error={errors.video_sort_order}
          />
          <input
            id="video_file"
            aria-label={t("video.title")}
            aria-invalid={errors.video_file ? "true" : undefined}
            aria-describedby={errors.video_file ? "video_file-error" : undefined}
            type="file"
            accept="video/*"
            onChange={(e) => setVideoFile(e.target.files?.[0] ?? null)}
            className="block w-full rounded-brand border border-champagne-beige bg-cream px-3 py-2 text-sm text-soft-brown file:mr-4 file:rounded-brand file:border-0 file:bg-charcoal file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-warm-ivory hover:file:bg-soft-brown focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-brown focus-visible:ring-offset-2"
          />
          {errors.video_file && <p id="video_file-error" className="text-sm text-red-700">{errors.video_file}</p>}
          {formData.video_file && (
            <p className="text-xs text-soft-brown/70">
              {t("video.selected", { name: formData.video_file.name })}
            </p>
          )}
          {videoDeleted && <p className="text-xs text-soft-brown/70">{t("video.deleteQueued")}</p>}
        </div>
        <Input
          id="price_cents" data-validation-field="price_cents" label={t("priceEur")}
          labelExtra={fieldInfo(t("fieldHelp.price"), t("priceEur"))}
          type="number"
          step="0.01"
          min="0"
          placeholder="0.00"
          value={priceDisplay}
          onChange={(e) => setPriceDisplay(e.target.value)}
          onBlur={(e) => {
            if (!e.target.validity.valid || !e.target.value) return;
            const cents = Math.round(Number(e.target.value) * 100);
            updateField("price_cents", cents);
            setPriceDisplay(cents > 0 ? (cents / 100).toFixed(2) : e.target.value);
          }}
          error={errors.price_cents}
        />
        <Input
          id="stock" data-validation-field="stock" label={t("stock")}
          labelExtra={fieldInfo(t("fieldHelp.stock"), t("stock"))}
          type="number"
          min="0"
          step="1"
          disabled={ledgerManaged}
          value={String(formData.stock)}
          onChange={(e) => {
            if (!ledgerManaged) updateField("stock", Number(e.target.value));
          }}
          error={errors.stock}
        />
        {ledgerManaged && (
          <div className="rounded-brand border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 sm:col-span-2">
            <p className="font-medium">{t("ledgerStockBlocked")}</p>
            <div className="mt-2 flex flex-wrap gap-3 text-xs">
              <Link href={product?.inventory_links?.movements_href ?? `/admin/inventory/movements?item_type=finished_good&item_id=${product?.id ?? ""}`} className="underline-offset-2 hover:underline">
                {t("inventoryLinks.movements")}
              </Link>
              <Link href={product?.inventory_links?.valuation_href ?? `/admin/inventory/valuation/layers?item_type=finished_good&item_id=${product?.id ?? ""}`} className="underline-offset-2 hover:underline">
                {t("inventoryLinks.valuation")}
              </Link>
              <Link href={`/admin/inventory/batches?product_id=${product?.id ?? ""}`} className="underline-offset-2 hover:underline">
                {t("inventoryLinks.batches")}
              </Link>
            </div>
          </div>
        )}
        <div className="w-full">
          <Input
            id="weight_grams" data-validation-field="weight_grams" label={t("weightGrams")}
            labelExtra={fieldInfo(t("fieldHelp.weight"), t("weightGrams"))}
            type="number"
            min="1"
            max={String(MAX_WEIGHT_GRAMS)}
            step="1"
            value={weightDisplay}
            onChange={(e) => setWeightDisplay(e.target.value)}
            onBlur={(e) => {
              if (!e.target.validity.valid || !e.target.value) return;
              const parsed = Number(e.target.value);
              updateField("weight_grams", parsed);
              setWeightDisplay(String(parsed));
            }}
            error={errors.weight_grams}
          />
        </div>
        <div data-field-group id="product-images-group" tabIndex={-1} aria-label={t("productImage")} aria-invalid={errors.image_files ? "true" : undefined} aria-describedby={errors.image_files ? "image_files-error" : undefined} className="sm:col-span-2 space-y-3">
          <AdminFieldLabel htmlFor="image_file" info={t("fieldHelp.productImage")}>
            {t("productImage")}
          </AdminFieldLabel>
          {images.length > 0 && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {images.map((image, index) => (
                <div key={image.id} className="rounded-brand border border-champagne-beige bg-warm-ivory p-2">
                  <div className="relative aspect-[4/5] w-full overflow-hidden rounded-brand">
                    <Image
                      src={previewUrl(image.thumbnail_url)}
                      alt=""
                      fill
                      sizes="160px"
                      className="object-cover"
                    />
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <Button type="button" variant="secondary" onClick={() => moveImage(index, -1)} disabled={index === 0}>
                      {t("moveUp")}
                    </Button>
                    <Button type="button" variant="secondary" onClick={() => moveImage(index, 1)} disabled={index === images.length - 1}>
                      {t("moveDown")}
                    </Button>
                    <Button type="button" variant={image.is_primary ? "primary" : "secondary"} onClick={() => setPrimaryImage(image.id)}>
                      {t("setPrimary")}
                    </Button>
                    <DeleteIconButton
                      label={tCommon("delete")}
                      onClick={() => removeImage(image.id)}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
          <input
            id="image_file"
            aria-invalid={errors.image_files ? "true" : undefined}
            aria-describedby={errors.image_files ? "image_files-error" : undefined}
            type="file"
            accept="image/jpeg,image/png"
            multiple
            disabled={images.length + formData.image_files.length >= 6}
            onChange={(e) => {
              addFiles(e.target.files);
              e.currentTarget.value = "";
            }}
            className="block w-full rounded-brand border border-champagne-beige bg-cream px-3 py-2 text-sm text-soft-brown file:mr-4 file:rounded-brand file:border-0 file:bg-charcoal file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-warm-ivory hover:file:bg-soft-brown focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-brown focus-visible:ring-offset-2"
          />
          {errors.image_files && (
            <p id="image_files-error" className="mt-1.5 text-sm text-red-700">{errors.image_files}</p>
          )}
          {formData.image_files.length > 0 && (
            <p className="mt-1.5 text-xs text-soft-brown/70">
              {t("selectedFiles", { count: formData.image_files.length })}
            </p>
          )}
          {product && (
            <div className="rounded-brand border border-champagne-beige bg-warm-ivory p-4">
              <div className="space-y-2">
                <p className="font-medium text-charcoal">{t("imageImport.title")}</p>
                <p className="text-sm text-soft-brown">{t("imageImport.description")}</p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Input
                    label={t("imageImport.imageUrl")}
                    value={importImageUrl}
                    onChange={(e) => setImportImageUrl(e.target.value)}
                    placeholder="/static/products/example.webp"
                  />
                  <Input
                    label={t("imageImport.thumbnailUrl")}
                    value={importThumbnailUrl}
                    onChange={(e) => setImportThumbnailUrl(e.target.value)}
                    placeholder="/static/products/example_thumb.webp"
                  />
                  <div className="sm:col-span-2">
                    <Input
                      label={t("imageImport.zoomUrl")}
                      value={importZoomUrl}
                      onChange={(e) => setImportZoomUrl(e.target.value)}
                      placeholder="/static/products/example_zoom.webp"
                    />
                  </div>
                </div>
                <p className="text-xs text-soft-brown/70">{t("imageImport.savedImmediately")}</p>
                {importError && <p className="text-sm text-red-700">{importError}</p>}
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => void handleImportExistingImage()}
                  disabled={
                    images.length + formData.image_files.length >= 6 ||
                    !importImageUrl.trim() ||
                    !importThumbnailUrl.trim()
                  }
                  isLoading={isImportingImage}
                >
                  {t("imageImport.action")}
                </Button>
              </div>
            </div>
          )}
          {cropQueue.length > 0 && cropQueue[0] && (
            <ImageCropEditor
              key={cropQueue.length}
              file={cropQueue[0]}
              onConfirm={handleCropConfirm}
              onCancel={handleCropCancel}
            />
          )}
          {pendingImageFiles && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-charcoal/60 p-4"
              onMouseDown={(event) => {
                if (event.target === event.currentTarget) setPendingImageFiles(null);
              }}
            >
              <div
                ref={largeImageDialogRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby="large-image-title"
                aria-describedby="large-image-desc"
                className="w-full max-w-md rounded-brand bg-warm-ivory p-5 shadow-lg"
              >
                <h2 id="large-image-title" className="font-heading text-lg text-charcoal">
                  {t("largeImageTitle")}
                </h2>
                <p id="large-image-desc" className="mt-2 text-sm text-soft-brown">
                  {t("largeImageWarning", {
                    size: formatFileSizeMb(pendingLargestImageSize),
                  })}
                </p>
                <div className="mt-5 flex justify-end gap-2">
                  <Button
                    ref={largeImageCancelRef}
                    type="button"
                    variant="secondary"
                    onClick={() => setPendingImageFiles(null)}
                  >
                    {tCommon("cancel")}
                  </Button>
                  <Button
                    type="button"
                    onClick={() => {
                      commitFiles(pendingImageFiles);
                      setPendingImageFiles(null);
                    }}
                  >
                    {t("addAnyway")}
                  </Button>
                </div>
              </div>
            </div>
          )}
        </div>
        <Input
          label={t("materials")}
          labelExtra={fieldInfo(t("fieldHelp.materials"), t("materials"))}
          placeholder={t("materialsPlaceholder")}
          value={formData.materials}
          onChange={(e) => updateField("materials", e.target.value)}
        />
        <Input
          id="days_to_craft" data-validation-field="days_to_craft" label={t("daysToCraft")}
          labelExtra={fieldInfo(t("fieldHelp.daysToCraft"), t("daysToCraft"))}
          type="number"
          min="1"
          placeholder={t("optional")}
          value={formData.days_to_craft !== null ? String(formData.days_to_craft) : ""}
          onChange={(e) => {
            const val = e.target.value ? Number(e.target.value) : null;
            updateField("days_to_craft", val);
          }}
        error={errors.days_to_craft}
          />
      </div>

      <div className="flex items-center gap-2">
        <input
          type="checkbox"
          id="is_featured"
          checked={formData.is_featured}
          onChange={(e) => updateField("is_featured", e.target.checked)}
          className="h-4 w-4 rounded border-champagne-beige text-muted-gold focus:ring-muted-gold"
        />
        <label htmlFor="is_featured" className="text-sm text-soft-brown">
          {t("featuredProduct")}
        </label>
        <AdminInfoPopover content={t("fieldHelp.featuredProduct")} fieldLabel={t("featuredProduct")} />
      </div>


      {/* Discount */}
      <div className="space-y-4 rounded-brand border border-champagne-beige p-4">
        <div className="flex items-center gap-2">
          <h2 className="font-heading text-lg text-charcoal">{t("discount.title")}</h2>
          <AdminInfoPopover content={t("discount.help")} fieldLabel={t("discount.title")} />
        </div>
        <div className="grid gap-6 sm:grid-cols-3">
          <Input
            id="discount_percent" data-validation-field="discount_percent" label={t("discount.percent")}
            labelExtra={fieldInfo(t("fieldHelp.discountPercent"), t("discount.percent"))}
            type="number"
            min="1"
            max="99"
            step="1"
            placeholder={t("optional")}
            value={discountPercent}
            onChange={(e) => setDiscountPercent(e.target.value)}
            error={errors.discount_percent}
          />
          <div className="w-full">
            <AdminFieldLabel htmlFor="discount_starts_at" info={t("fieldHelp.discountDates")}>
              {t("discount.startsAt")}
            </AdminFieldLabel>
            <input
              id="discount_starts_at"
              data-validation-field="discount_window"
              aria-invalid={errors.discount_window ? "true" : undefined}
              aria-describedby={errors.discount_window ? "discount_window-error" : undefined}
              type="datetime-local"
              value={discountStart}
              onChange={(e) => setDiscountStart(e.target.value)}
              className="h-10 w-full rounded-brand border border-champagne-beige bg-cream px-3 text-soft-brown focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-brown focus-visible:ring-offset-2"
            />
          </div>
          <div className="w-full">
            <AdminFieldLabel htmlFor="discount_ends_at" info={t("fieldHelp.discountDates")}>
              {t("discount.endsAt")}
            </AdminFieldLabel>
            <input
              id="discount_ends_at"
              data-validation-field="discount_window"
              aria-invalid={errors.discount_window ? "true" : undefined}
              aria-describedby={errors.discount_window ? "discount_window-error" : undefined}
              type="datetime-local"
              value={discountEnd}
              onChange={(e) => setDiscountEnd(e.target.value)}
              className="h-10 w-full rounded-brand border border-champagne-beige bg-cream px-3 text-soft-brown focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-brown focus-visible:ring-offset-2"
            />
          </div>
        </div>
        {errors.discount_window && (
          <p id="discount_window-error" className="text-sm text-red-700">{errors.discount_window}</p>
        )}
        {showDiscountPreview && (
          <p className="text-sm text-soft-brown">
            {t("discount.preview", { price: formatPrice(discountPreviewCents) })}
          </p>
        )}
      </div>

      <div className="flex items-center gap-2">
        <input
          type="checkbox"
          id="is_active"
          aria-invalid={errors.is_active ? "true" : undefined}
          aria-describedby={errors.is_active ? "is_active-error" : undefined}
          checked={formData.is_active}
          onChange={(e) => updateField("is_active", e.target.checked)}
          className="h-4 w-4 rounded border-champagne-beige text-muted-gold focus:ring-muted-gold"
        />
        <label htmlFor="is_active" className="text-sm text-soft-brown">
          {t("activeProduct")}
        </label>
        <AdminInfoPopover content={t("fieldHelp.activeProduct")} fieldLabel={t("activeProduct")} />
      </div>

      {errors.is_active && <p id="is_active-error" className="text-sm text-red-700">{errors.is_active}</p>}

      <div className="flex items-center gap-3 border-t border-champagne-beige pt-6">
        <Button type="submit" isLoading={isSubmitting} disabled={Boolean(pendingImageFiles)}>
          {submitLabel}
        </Button>
        <Button
          type="button"
          variant="secondary"
          onClick={() => router.push("/admin/products")}
        >
          {tCommon("cancel")}
        </Button>
      </div>
    </form>
  );
}

function productTranslationGaps(formData: ProductFormData): AdminTranslationGap[] {
  const fields: Array<[string, string, string, string]> = [
    ["name_bg", "Product > Name BG", formData.name_en, formData.name_bg],
    ["description_bg", "Product > Description BG", formData.description_en, formData.description_bg],
    ["safety_warnings_bg", "Product > Safety warnings BG", formData.safety_warnings_en, formData.safety_warnings_bg],
    ["care_instructions_bg", "Product > Care instructions BG", formData.care_instructions_en, formData.care_instructions_bg],
  ];
  return fields
    .filter(([, , en, bg]) => isMissingTranslation(en, bg))
    .map(([fieldId, label]) => ({ id: `product-${fieldId}`, label, fieldId }));
}
