'use client';

import { useEffect } from 'react';
import Link from 'next/link';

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
    <div className="admin-paper px-4 py-8 sm:px-6">
      <p className="admin-eyebrow">500</p>
      <h1 className="m-0 text-h3 font-bold">系统出错了</h1>
      <p className="mt-2 max-w-md text-body-sm" style={{ color: 'var(--slate)' }}>
        抱歉，遇到了一个意外错误。请稍后重试，或联系技术支持。
      </p>
      <div className="mt-6 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={reset}
          className="admin-btn-primary cursor-pointer text-sm">
          重试
        </button>
        <Link href="/admin" className="admin-btn-ghost cursor-pointer text-sm">返回仪表盘</Link>
      </div>
    </div>
  );
}
