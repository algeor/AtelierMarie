import { Skeleton } from "@/components/ui/Skeleton";

export default function ProductsLoading() {
  return (
    <main className="editorial-band px-4 py-2 sm:px-6 sm:py-12 lg:px-8 lg:py-16">
      <div className="mx-auto max-w-7xl">
        {/* Heading skeleton */}
        <Skeleton className="mb-1 h-10 w-64 sm:mb-9" />

        <div className="mb-1 flex flex-nowrap items-center justify-between gap-3 sm:mb-6 sm:flex-wrap">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-[54px] w-[150px] rounded-brand" />
        </div>

        {/* Product grid skeleton */}
        <div className="grid grid-cols-1 gap-x-6 gap-y-10 md:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="space-y-3">
              <Skeleton className="aspect-square w-full rounded-brand md:aspect-[4/5]" />
              <Skeleton className="h-5 w-3/4" />
              <Skeleton className="h-4 w-1/3" />
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}
