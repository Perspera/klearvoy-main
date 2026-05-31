import React from 'react';

function SkeletonBlock({ className }: { className?: string }) {
  return (
    <div className={`animate-pulse bg-gray-200 rounded ${className || ''}`} />
  );
}

export default function ProductDetailLoading() {
  return (
    <div className="min-h-screen bg-background">
      {/* Hero Skeleton */}
      <section className="relative h-[50vh] flex items-center bg-gray-300 animate-pulse">
        <div className="absolute inset-0 bg-gray-300" />
        <div className="relative z-10 max-w-7xl mx-auto px-6 lg:px-8 w-full">
          <SkeletonBlock className="h-14 w-2/3 bg-gray-400 rounded" />
          <SkeletonBlock className="h-6 w-40 mt-4 bg-gray-400 rounded" />
        </div>
      </section>

      {/* Product Details Skeleton */}
      <section className="py-24 bg-white">
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-16">
            {/* Product Image Placeholder */}
            <div className="relative h-[500px] bg-gray-100 rounded-lg animate-pulse flex items-center justify-center">
              <svg
                className="w-24 h-24 text-gray-300"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={1.5}
                  d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
                />
              </svg>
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
                  <div key={i} className="flex justify-between py-2 border-b border-gray-100">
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
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i}>
                <div className="relative h-64 overflow-hidden mb-4 bg-white rounded-lg animate-pulse flex items-center justify-center">
                  <svg
                    className="w-12 h-12 text-gray-300"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={1.5}
                      d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
                    />
                  </svg>
                </div>
                <SkeletonBlock className="h-6 w-3/4 mb-2" />
                <SkeletonBlock className="h-4 w-full" />
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
