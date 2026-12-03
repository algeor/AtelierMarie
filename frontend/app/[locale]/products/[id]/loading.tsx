import { Skeleton } from "@/components/ui/Skeleton";

export default function ProductDetailLoading() {
  return (
    <main className="editorial-band px-4 py-6 text-text sm:px-6 lg:px-8 lg:py-16">
      <div className="mx-auto grid max-w-7xl grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,0.85fr)] lg:gap-x-14">
        <div className="flex flex-col gap-4 lg:contents">
          <div className="space-y-3 lg:col-start-2 lg:row-start-1 lg:pt-6">
            <Skeleton className="h-10 w-3/4" />
            <Skeleton className="h-8 w-32" />
            <Skeleton className="h-6 w-20 rounded-pill" />
          </div>
          <div className="space-y-3 lg:col-start-2 lg:row-start-3">
            <Skeleton className="h-11 w-36" />
            <Skeleton className="h-12 w-full sm:w-48" />
          </div>
        </div>

        <Skeleton className="aspect-[4/5] w-full rounded-brand lg:col-start-1 lg:row-start-1 lg:row-span-3" />

        <div className="space-y-2 lg:col-start-2 lg:row-start-2">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      </div>
    </main>
  );
}
