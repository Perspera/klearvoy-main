'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiClient, ProductCreateRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import ProductForm, { ProductFormData } from '@/components/admin/ProductForm';
import { adminText, adminTextMuted } from '@/lib/admin-theme';

export default function AdminAddProduct() {
  const router = useRouter();
  const { user } = useAuth();
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (data: ProductFormData, uploadedUrls: string[]) => {
    setIsSubmitting(true);
    try {
      const payload: ProductCreateRequest = {
        ...data,
        creator: data.creator || user?.name,
        imagePaths: uploadedUrls,
      };
      const response = await apiClient.createProduct(payload);
      if (response.success) {
        router.push('/admin/products?created=1');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-2xl font-bold" style={adminText}>添加产品</h1>
          <p className="text-sm mt-0.5" style={adminTextMuted}>创建新的产品信息</p>
        </div>
        <button onClick={() => router.push('/admin/products')}
          className="inline-flex items-center gap-2 transition-colors cursor-pointer"
          style={{ color: 'var(--admin-text-muted)' }}
          onMouseEnter={e => { e.currentTarget.style.color = '#f1f1f3'; }}
          onMouseLeave={e => { e.currentTarget.style.color = 'var(--admin-text-muted)'; }}
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
          </svg>
          返回列表
        </button>
      </div>

      <ProductForm
        onSubmit={handleSubmit}
        isSubmitting={isSubmitting}
        submitLabel="添加产品"
      />
    </div>
  );
}
