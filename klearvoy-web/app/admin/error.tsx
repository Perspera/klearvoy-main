'use client';

import { useEffect } from 'react';

export default function AdminError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('Admin Error Boundary:', error);
  }, [error]);

  return (
    <div
      className="min-h-screen flex items-center justify-center"
      style={{ background: 'var(--admin-bg)', color: 'var(--admin-text)' }}
    >
      <div className="text-center px-6">
        <h1
          className="text-8xl md:text-9xl font-bold select-none"
          style={{ color: 'rgba(239,68,68,0.08)' }}
        >
          500
        </h1>
        <div className="-mt-12 mb-8">
          <h2
            className="text-2xl md:text-3xl font-bold mb-4"
            style={{ color: 'var(--admin-text)' }}
          >
            系统出错了
          </h2>
          <p
            className="max-w-md mx-auto mb-8"
            style={{ color: 'var(--admin-text-secondary)' }}
          >
            抱歉，遇到了一个意外错误。请稍后重试，或联系技术支持。
          </p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <button
              onClick={reset}
              className="inline-flex items-center px-8 py-3 text-sm font-semibold rounded-full transition-all duration-300 cursor-pointer"
              style={{
                background: 'linear-gradient(135deg, #06d6f0, #a855f7)',
                color: '#fff',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.boxShadow = '0 0 20px rgba(6,214,240,0.3)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.boxShadow = 'none';
              }}
            >
              重试
            </button>
            <a
              href="/admin"
              className="inline-flex items-center px-8 py-3 text-sm font-semibold rounded-full transition-all duration-300 cursor-pointer"
              style={{
                border: '1px solid var(--admin-border)',
                color: 'var(--admin-text-secondary)',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = 'var(--admin-bg-hover)';
                e.currentTarget.style.color = 'var(--admin-text)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = 'transparent';
                e.currentTarget.style.color = 'var(--admin-text-secondary)';
              }}
            >
              返回仪表盘
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
