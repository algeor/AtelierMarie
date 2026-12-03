import { getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { getProductRecommendations } from "@/lib/api";
import { ProductCard } from "./ProductCard";
import { ProductGrid } from "./ProductGrid";

export async function ProductRecommendations({
  productId,
  locale,
}: { productId: string; locale: Locale }) {
  try {
    const result = await getProductRecommendations(productId, locale, 4);
    if (result.products.length === 0) return null;
    const t = await getTranslations({ locale, namespace: "products" });
    return (
      <section
        className="mx-auto mt-14 max-w-7xl border-t editorial-divider pt-8"
        aria-labelledby="product-recommendations-heading"
      >
        <h2 id="product-recommendations-heading" className="mb-6 font-heading text-2xl text-text">
          {t("suggestedForYou")}
        </h2>
        <ProductGrid>
          {result.products.map((product, index) => (
            <ProductCard key={product.id} product={product} index={index} />
          ))}
        </ProductGrid>
      </section>
    );
  } catch {
    return null;
  }
}
