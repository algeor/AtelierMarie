import { cn } from "@/lib/utils";
import type { ProductView } from "./productView";

interface ProductGridProps {
  children: React.ReactNode;
  className?: string;
  view?: ProductView;
}

export function ProductGrid({ children, className, view = "grid" }: ProductGridProps) {
  return (
    <div
      data-product-view={view}
      className={cn(
        "grid",
        view === "grid" && "grid-cols-1 gap-x-6 gap-y-10 md:grid-cols-2 lg:grid-cols-4",
        view === "compact" && "grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6",
        view === "list" && "grid-cols-1 gap-6",
        className,
      )}
    >
      {children}
    </div>
  );
}
