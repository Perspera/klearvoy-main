'use client';

import { useEffect } from 'react';
import Link from 'next/link';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('Global Error Boundary:', error);
  }, [error]);

  return (
    <div className="min-h-screen bg-[#0a0a0f] flex items-center justify-center">
      <div className="text-center px-6">
        <h1 className="text-8xl md:text-9xl font-bold text-[rgba(239,68,68,0.08)] select-none">
          500
        </h1>
        <div className="-mt-12 mb-8">
          <h2 className="text-2xl md:text-3xl font-bold text-[#f1f1f3] mb-4">
            Something Went Wrong
          </h2>
          <p className="text-[#8b8b96] max-w-md mx-auto mb-8">
            An unexpected error occurred. Please try again later.
          </p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <button
              onClick={reset}
              className="px-8 py-3 text-sm font-semibold text-white rounded-full transition-all duration-300 cursor-pointer"
              style={{ background: 'linear-gradient(135deg, #06d6f0, #a855f7)' }}
            >
              Try Again
            </button>
            {/* 用 next/link 而不是裸 <a>：裸 <a href="/"> 是整页刷新，
                既丢掉客户端路由状态，也被 @next/next/no-html-link-for-pages 判为错误。 */}
            <Link
              href="/"
              className="px-8 py-3 text-sm font-semibold text-[#8b8b96] rounded-full transition-all duration-300 cursor-pointer border border-[rgba(255,255,255,0.06)] hover:bg-[#1a1a24] hover:text-[#f1f1f3]"
            >
              Back to Home
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
