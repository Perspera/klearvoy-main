'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { apiClient, type ProductResponse, type ProductUpdateRequest } from '@/lib/api';
import ProductForm, { type ProductFormData } from '@/components/admin/ProductForm';
import { adminText, adminTextSecondary, adminTextMuted } from '@/lib/admin-theme';

export default function AdminEditProduct() {
  const router = useRouter();
  const params = useParams();
  const productId = params.id as string;
  const numericId = parseInt(productId);

  const [product, setProduct] = useState<ProductResponse | null>(null);
  const [initialData, setInitialData] = useState<ProductFormData | undefined>();
  const [existingImages, setExistingImages] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const fetchProduct = useCallback(async () => {
    setLoading(true);
    try {
      const response = await apiClient.getAdminProductById(numericId);
      if (response.success && response.data) {
        const p = response.data;
        setProduct(p);
        setInitialData({
          companyCode: p.companyCode,
          nameCn: p.nameCn,
          nameEn: p.nameEn,
          installationMethod: p.installationMethod,
          material: p.material,
          seriesId: p.seriesId,
          subtype: p.subtype,
          status: p.status ?? '正常',
          remark: p.remark ?? '',
        });
        if (p.images && p.images.length > 0) {
          setExistingImages(p.images);
        } else if (p.imagePath) {
          setExistingImages([p.imagePath]);
        }
      }
    } catch {
      setFetchError('获取产品信息失败');
    } finally {
      setLoading(false);
    }
  }, [productId]);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- 后台「进入页面即取数」的既有交互（fetch 里会同步 setLoading(true)）；改成编译器友好写法需要把 loading 标志挪进各触发器，属后台批量重构、需登录后台回归，已记入 docx/优化点.md 的 OP-12
  useEffect(() => { fetchProduct(); }, [fetchProduct]);

  const handleSubmit = async (data: ProductFormData, uploadedUrls: string[]) => {
    // 乐观锁（OP-49）：必须回传读取时的版本号。取不到就明确失败，而不是发一个
    // 假的版本号——那只会把"读不到版本"变成后端一句难懂的 409。
    if (!product || product.version === undefined) {
      setFetchError('未取得该产品的版本号，请刷新页面后重试');
      return;
    }
    setIsSubmitting(true);
    setFetchError('');
    try {
      const payload: ProductUpdateRequest = { ...data, imagePaths: uploadedUrls, version: product.version };
      const response = await apiClient.updateProduct(numericId, payload);
      if (response.success) {
        router.push('/admin/products?updated=1');
      }
    } catch (err) {
      // 409 = 期间已被他人改过：把后端文案（"内容已被他人修改，请刷新后重试"）如实显示，
      // 不能笼统报"保存失败"——用户会以为是网络问题而反复重试，每次都覆盖回去。
      setFetchError(err instanceof Error ? err.message : '保存失败');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Invalid ID
  if (isNaN(numericId)) {
    return (
      <div className="text-center py-20">
        <svg className="w-16 h-16 mx-auto mb-4" style={adminTextMuted} fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
        <h3 className="text-lg font-medium mb-2" style={adminTextSecondary}>无效的产品 ID</h3>
        <p className="mb-6" style={adminTextMuted}>请通过产品列表访问编辑页面</p>
        <button onClick={() => router.push('/admin/products')}
          className="inline-flex items-center gap-2 px-6 py-3 rounded-full transition-all duration-300 cursor-pointer"
          style={{ background: 'linear-gradient(135deg, #06d6f0, #a855f7)', color: '#fff' }}>
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
          </svg>
          返回产品列表
        </button>
      </div>
    );
  }

  // Loading
  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-8 w-48 rounded-2xl animate-pulse" style={{ background: 'var(--admin-bg-card)' }} />
        <div className="admin-card p-6 space-y-6 animate-pulse">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-12 rounded-2xl" style={{ background: 'var(--admin-bg-hover)' }} />
          ))}
        </div>
      </div>
    );
  }

  // Fetch error
  if (fetchError || !product) {
    return (
      <div className="text-center py-20">
        <svg className="w-16 h-16 mx-auto mb-4" style={adminTextMuted} fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
        <h3 className="text-lg font-medium mb-2" style={adminTextSecondary}>{fetchError || '产品不存在'}</h3>
        <button onClick={() => router.push('/admin/products')}
          className="inline-flex items-center gap-2 px-6 py-3 rounded-full transition-all duration-300 cursor-pointer mt-4"
          style={{ background: 'linear-gradient(135deg, #06d6f0, #a855f7)', color: '#fff' }}>
          返回产品列表
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-2xl font-bold" style={adminText}>编辑产品</h1>
          <p className="text-sm mt-0.5" style={adminTextMuted}>
            {product.nameCn} / {product.nameEn} · {product.companyCode}
          </p>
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
        key={product.id} // force remount on product change
        initialData={initialData}
        existingImages={existingImages}
        onSubmit={handleSubmit}
        isSubmitting={isSubmitting}
        submitLabel="保存修改"
      />
    </div>
  );
}
