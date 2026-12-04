"use client";

import { CHRISTMAS_ENABLED } from "@/lib/christmas";
import christmas from "@/components/seasonal/Christmas.module.css";
import { useMemo, useRef } from "react";
import { Link } from "@/i18n/navigation";
import { ScrollReveal } from "@/components/motion";
import { ProductImage } from "./ProductImage";
import { PriceDisplay } from "./PriceDisplay";
import { SaveProductButton } from "./SaveProductButton";
import { SavedProductFeedback } from "./SavedProductFeedback";
import { AddToCartButton } from "@/components/cart/AddToCartButton";
import type { ProductResponse } from "@/lib/types";
import { cn } from "@/lib/utils";
import { productImageSizes, type ProductView } from "./productView";
import {
  trackProductClick,
  useProductImpression,
  type ProductDiscoveryContext,
} from "./productAnalytics";

interface ProductCardProps {
  product: ProductResponse;
  returnTo?: string;
  index?: number;
  listingContext?: string;
  activeFilters?: string;
  sort?: string;
  resultCount?: number;
  totalCount?: number;
  view?: ProductView;
}

export function ProductCard({
  product,
  returnTo,
  index,
  listingContext,
  activeFilters,
  sort,
  resultCount,
  totalCount,
  view = "grid",
}: ProductCardProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const discoveryContext = useMemo<ProductDiscoveryContext>(
    () => ({
      index,
      listingContext,
      activeFilters,
      sort,
      resultCount,
      totalCount,
    }),
    [activeFilters, index, listingContext, resultCount, sort, totalCount],
  );

  useProductImpression(cardRef, product, discoveryContext);

  return (
    <ScrollReveal index={index ?? 0} className="group relative min-w-0">
    <div ref={cardRef} className={cn(
      "relative min-w-0",
      view === "list" && "grid grid-cols-[96px_minmax(0,1fr)] grid-rows-[auto_1fr] gap-x-4 gap-y-3 border-b editorial-divider pb-6 sm:grid-cols-[160px_minmax(0,1fr)] sm:gap-x-6",
    )}>
      <Link
        href={`/products/${product.id}${returnTo ? `?${new URLSearchParams({ returnTo })}` : ""}`}
        onClick={() => trackProductClick(product, discoveryContext, "card")}
        className={cn(
          "block min-w-0 rounded-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-brown focus-visible:ring-offset-2 focus-visible:ring-offset-warm-ivory",
          view === "list" && "col-span-2 col-start-1 row-span-2 row-start-1 grid grid-cols-subgrid grid-rows-subgrid",
        )}
      >
        <div className={cn(
          "motion-safe:transition-transform motion-safe:duration-300 motion-safe:ease-brand motion-safe:group-hover:-translate-y-1 motion-safe:group-focus-within:-translate-y-1",
          view === "list" && "col-span-2 row-span-2 grid grid-cols-subgrid grid-rows-subgrid items-start",
        )}>
          <ProductImage
            name={product.name}
            imageUrl={product.video?.poster_url ?? product.primary_image_url}
            sizes={productImageSizes[view]}
            className={cn(
              "editorial-image-settle shadow-sm shadow-border/10",
              CHRISTMAS_ENABLED && christmas.productDecoration,
              CHRISTMAS_ENABLED && (view === "list" ? christmas.productList : christmas.productWithSave),
              view === "grid" && "aspect-square md:aspect-[4/5]",
              view === "list" && "col-start-1 row-span-2 row-start-1",
            )}
          />
          <div className={cn("mt-3 min-w-0 space-y-1", view === "list" && "col-start-2 row-start-1 mt-0 space-y-2")}>
            <h3 className="font-heading text-base text-charcoal line-clamp-2 break-words leading-snug">
              {product.name}
            </h3>
            <p className="text-sm font-medium text-soft-brown">
              <PriceDisplay product={product} />
            </p>
          </div>
        </div>
      </Link>
      <SaveProductButton
        productId={product.id}
        productName={product.name}
        className={cn(
          "absolute right-3 top-3 z-10",
          view === "compact" && "right-2 top-2",
          view === "list" && "left-2 right-auto top-2",
          CHRISTMAS_ENABLED && view !== "list" && christmas.productSave,
          CHRISTMAS_ENABLED && view === "compact" && christmas.productSaveCompact,
        )}
      />
      <div className={cn(
        "mt-3 min-w-0",
        view === "list" && "relative col-start-2 row-start-2 mt-0 self-start sm:max-w-xs",
      )}>
        <AddToCartButton
          productId={product.id}
          productName={product.name}
          canOrder={product.can_order}
          availableNow={product.available_now}
          className={cn(
            "h-auto min-h-11 w-full whitespace-normal py-2 text-sm",
            view !== "grid" && "px-2 sm:w-full",
          )}
        />
        <SavedProductFeedback productId={product.id} />
      </div>
    </div>
    </ScrollReveal>
  );
}
