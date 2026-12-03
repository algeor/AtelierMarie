export const PRODUCT_VIEWS = ["grid", "compact", "list"] as const;
export type ProductView = (typeof PRODUCT_VIEWS)[number];

export const PRODUCT_VIEW_STORAGE_KEY = "atelier-marie:product-view:v1";

export function isProductView(value: unknown): value is ProductView {
  return PRODUCT_VIEWS.some((view) => view === value);
}

export const productImageSizes: Record<ProductView, string> = {
  grid: "(max-width: 767px) calc(100vw - 32px), (max-width: 1023px) calc((100vw - 72px) / 2), (max-width: 1343px) calc((100vw - 136px) / 4), 302px",
  compact: "(max-width: 767px) calc((100vw - 48px) / 2), (max-width: 1023px) calc((100vw - 80px) / 3), (max-width: 1279px) calc((100vw - 112px) / 4), (max-width: 1343px) calc((100vw - 144px) / 6), 200px",
  list: "(max-width: 639px) 96px, 160px",
};
