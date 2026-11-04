import { Photo } from '@/components/icons';
import { productCardGridClassName } from '@/components/products/product-card-grid';

function SkeletonBlock({ className }: { className?: string }) {
  // 圆角走档位值 rounded-2xl：细条（h-4~h-14）上 CSS 会把半径按高度等比压到胶囊形，
  // 与大块占位（h-24/h-28）视觉上都成立，所以基类只留一档。
  return (
    <div className={`animate-pulse bg-zinc-200 rounded-2xl ${className || ''}`} />
  );
}

export default function ProductDetailLoading() {
  return (
    <div className="min-h-dvh bg-background">
      {/* Hero Skeleton */}
      <section className="relative h-[50vh] flex items-center bg-zinc-300 animate-pulse">
        <div className="absolute inset-0 bg-zinc-300" />
        <div className="relative z-10 max-w-7xl mx-auto px-6 lg:px-8 w-full">
          <SkeletonBlock className="h-14 w-2/3 bg-zinc-400" />
          <SkeletonBlock className="h-6 w-40 mt-4 bg-zinc-400" />
        </div>
      </section>

      {/* Product Details Skeleton */}
      <section className="py-24 bg-white">
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-16">
            {/* Product Image Placeholder */}
            <div className="relative h-[500px] bg-zinc-100 rounded-2xl animate-pulse flex items-center justify-center">
              <Photo size={96} className="text-zinc-300" />
            </div>

            {/* Product Info Skeleton */}
            <div className="space-y-6">
              <SkeletonBlock className="h-9 w-3/4" />
              <SkeletonBlock className="h-5 w-2/3" />
              <SkeletonBlock className="h-4 w-32" />

              {/* Specs */}
              <div className="space-y-3 pt-4">
                <SkeletonBlock className="h-6 w-40" />
                {Array.from({ length: 5 }).map((_, i) => (
                  <div key={i} className="flex justify-between py-2 border-b border-zinc-100">
                    <SkeletonBlock className="h-4 w-20" />
                    <SkeletonBlock className="h-4 w-32" />
                  </div>
                ))}
              </div>

              {/* Notes */}
              <div className="space-y-2">
                <SkeletonBlock className="h-6 w-16" />
                <SkeletonBlock className="h-24 w-full" />
              </div>

              {/* Customization Banner */}
              <SkeletonBlock className="h-28 w-full" />

              {/* Action Buttons */}
              <div className="flex flex-col sm:flex-row gap-4">
                <SkeletonBlock className="h-14 flex-1 rounded-full" />
                <SkeletonBlock className="h-14 flex-1 rounded-full" />
                <SkeletonBlock className="h-14 flex-1 rounded-full" />
                <SkeletonBlock className="h-14 flex-1 rounded-full" />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Related Products Skeleton */}
      <section className="py-24 bg-card-bg">
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          <SkeletonBlock className="h-9 w-64 mx-auto mb-12" />
          <div className={productCardGridClassName}>
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="overflow-hidden rounded-2xl border border-[var(--border-soft)] bg-white">
                <div className="relative flex aspect-[4/3] items-center justify-center bg-zinc-100 animate-pulse">
                  <Photo size={48} className="text-zinc-300" />
                </div>
                <div className="px-4 pb-5 pt-4">
                  <SkeletonBlock className="mb-2 h-3 w-16" />
                  <SkeletonBlock className="mb-2 h-5 w-3/4" />
                  <SkeletonBlock className="h-4 w-full" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
