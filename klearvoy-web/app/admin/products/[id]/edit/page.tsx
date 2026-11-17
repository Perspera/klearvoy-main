'use client';

import { useRef, useState } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { apiClient, type ProductUpdateRequest } from '@/lib/api';
import { productImages, invalidateCatalogCache } from '@/lib/catalog';
import { translationEntry } from '@/lib/translations';
import { toForm, toPayload } from '@/lib/product-form-mapping';
import { useAdminFetch } from '@/lib/useAdminFetch';
import ProductForm, { type ProductFormData, type ProductFormHandle } from '@/components/admin/ProductForm';
import type { Ref } from 'react';
import AdminDialog from '@/components/admin/AdminDialog';
import { AdminBanner } from '@/components/admin/AdminListChrome';
import { adminTextMuted, adminTextSecondary } from '@/lib/admin-theme';
import { ExclamationCircle, QuestionMarkCircle } from '@/components/icons';

export function ProductEditPanel({
  productId,
  onDone,
  onCancel,
  formRef,
}: {
  productId: number;
  onDone: () => void;
  onCancel: () => void;
  formRef?: Ref<ProductFormHandle>;
}) {
  const numericId = productId;

  const [isSubmitting, setIsSubmitting] = useState(false);
  // ⚠️ 保存失败必须与「取不到产品」分开：后者要整页错误态，前者必须**保留表单**。
  //    此前两者共用 fetchError，任何 409/400/网络错误都会把 ProductForm 卸载，用户改了一半的内容全丢。
  const [saveError, setSaveError] = useState('');

  /**
   * 取数走 lib/useAdminFetch（OP-12）：effect 里不再直接 setState，也不需要白条 disable。
   * 表单初值与已有图片都由取数结果派生——旧写法用两个 state 承接，等于把同一份数据存了两遍。
   */
  const { data, loading, error: fetchError } = useAdminFetch(
    async () => {
      const response = await apiClient.getAdminProductById(numericId);
      if (!response.success || !response.data) throw new Error(response.message || '获取产品信息失败');
      const p = response.data;
      const initialData: ProductFormData = {
        companyCode: p.companyCode,
        installationMethod: p.installationMethod,
        material: p.material,
        // 无结构系列时 series_id 为 null。表单用 0 表示未选择；提交时省略该键
        // （更新接口非 null 会写入系列，本轮不加清空哨兵）。
        seriesId: p.seriesId ?? 0,
        // subtype 是 DB 可空列（V1__baseline.sql 的 products.subtype），表单初值必须是字符串。
        // 此前契约把可空性丢了（DTO 上没标 @Schema(nullable = true)），所以这处漏了兜底
        // 而 `tsc` 一路放行——现在契约如实表达可空，它变成了编译错误。同批的 status/remark
        // 本来就写了兜底，这里补齐成同一口径。
        subtype: p.subtype ?? '',
        status: p.status ?? '正常',
        remark: p.remark ?? '',
        // T05 新维度回填。类目/风格系列用 **0 = 未选择**（与后端 `categoryId=0 → 清除` 同一哨兵）；
        // 多选维度取关系行的 code；变体逐字段 `?? undefined`（可空列 → 表单的"未填"）。
        shtModel: p.shtModel ?? '',
        categoryId: p.category?.id ?? 0,
        styleId: p.style?.id ?? 0,
        // `code` 在契约里是可选字段，故过滤掉空值再回填（不能让 undefined 进 `string[]`）。
        materialCodes: (p.materials ?? []).map(m => m.code).filter((c): c is string => Boolean(c)),
        finishCodes: (p.finishes ?? []).map(f => f.code).filter((c): c is string => Boolean(c)),
        variants: p.variants?.map(v => ({
          variantCode: v.variantCode ?? undefined,
          sizeText: v.sizeText ?? undefined,
          lengthMm: v.lengthMm ?? undefined,
          widthMm: v.widthMm ?? undefined,
          heightMm: v.heightMm ?? undefined,
          thicknessMm: v.thicknessMm ?? undefined,
          installMethodCode: v.installMethodCode ?? undefined,
          isDefault: v.isDefault,
          sortOrder: v.sortOrder,
        })) ?? [],
        // B11：名称/描述已迁到翻译表，10 语言编辑面板的初值经 `toForm` 读入
        // （**数据口径**：只有真的存在该语言行才进模型，未翻译的语言不出现）。
        translations: toForm(p),
      };
      return {
        product: p,
        initialData,
        // 与前台 catalog.productImages() 同一顺序：productImages（封面优先）→ images → imagePath。
        // 新图只进 product_images，旧列是空的；这里若只看旧列，表单会把 imagePaths 提交成 []，
        // 保存时整组替换把图删掉。不要把封面写回 imagePath。
        existingImages: productImages(p),
      };
    },
    [numericId],
    '获取产品信息失败',
  );
  const product = data?.product ?? null;
  const initialData = data?.initialData;
  const existingImages = data?.existingImages ?? [];

  const handleSubmit = async (data: ProductFormData, uploadedUrls: string[]) => {
    // 乐观锁（OP-49）：必须回传读取时的版本号。取不到就明确失败，而不是发一个
    // 假的版本号——那只会把"读不到版本"变成后端一句难懂的 409。
    if (!product || product.version === undefined) {
      setSaveError('未取得该产品的版本号，请刷新页面后重试');
      return;
    }
    setIsSubmitting(true);
    setSaveError('');
    try {
      // B11：逐字段显式构造（`...data` 会把本地表单模型原样塞进去），译文经 `toPayload`
      // 折成契约形状；`version` 必须回传（乐观锁，缺了后端 409）。
      // T05 新维度的"发 / 不发"是**刻意分开**的（更新是部分更新语义）：
      // · `categoryId` / `styleId` **总是发**：表单用 0 表示"未选择"，而 null 在更新接口里
      //   是"不动"——不发就永远清不掉已选的类目；
      // · `materialCodes` / `finishCodes` **总是发**：空数组 = 清空全部，是合法且明确的意图；
      // · `variants` **仅非空时发**：空数组会被后端 400 拒绝（每产品至少 1 个变体），
      //   而"一行都没有"在这里只可能是用户删光了所有行，本就不该被当成"清空变体"提交。
      const payload: ProductUpdateRequest = {
        installationMethod: data.installationMethod,
        material: data.material,
        // 0 = 未选择。整键省略后后端不改 series；已有系列仍回传原 id。
        // 不要把 0 发给更新接口：非 null 会 setSeries，而 0 不是任何系列。
        ...(data.seriesId ? { seriesId: data.seriesId } : {}),
        subtype: data.subtype,
        status: data.status,
        remark: data.remark,
        imagePaths: uploadedUrls,
        shtModel: data.shtModel ?? '',
        categoryId: data.categoryId ?? 0,
        styleId: data.styleId ?? 0,
        materialCodes: data.materialCodes ?? [],
        finishCodes: data.finishCodes ?? [],
        variants: data.variants && data.variants.length > 0 ? data.variants : undefined,
        version: product.version,
        ...toPayload(data.translations),
      };
      const response = await apiClient.updateProduct(numericId, payload);
      if (response.success) {
        invalidateCatalogCache();
        onDone();
      }
    } catch (err) {
      // 409 = 期间已被他人改过：把后端文案（"内容已被他人修改，请刷新后重试"）如实显示，
      // 不能笼统报"保存失败"——用户会以为是网络问题而反复重试，每次都覆盖回去。
      setSaveError(err instanceof Error ? err.message : '保存失败');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Invalid ID
  if (isNaN(numericId)) {
    return (
      <div className="text-center py-20">
        <ExclamationCircle size={64} className="mx-auto mb-4" style={adminTextMuted} />
        <h3 className="text-lg font-medium mb-2" style={adminTextSecondary}>无效的产品 ID</h3>
        <p className="mb-6" style={adminTextMuted}>请通过产品列表访问编辑页面</p>
        <button type="button" onClick={onCancel} className="admin-btn-primary cursor-pointer text-sm">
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
        <QuestionMarkCircle size={64} className="mx-auto mb-4" style={adminTextMuted} />
        <h3 className="text-lg font-medium mb-2" style={adminTextSecondary}>{fetchError || '产品不存在'}</h3>
        <button type="button" onClick={onCancel} className="admin-btn-primary mt-4 cursor-pointer text-sm">
          返回产品列表
        </button>
      </div>
    );
  }

  const zhName = translationEntry(product.translations, 'zh')?.name;
  const enName = translationEntry(product.translations, 'en')?.name;
  return (
    <div>
      <p className="mb-3 text-xs" style={{ color: 'var(--muted)' }}>
        {`${zhName || '未命名'}${enName ? ` / ${enName}` : ''} · ${product.companyCode}`}
      </p>

      {saveError && (
        <div role="alert">
          <AdminBanner tone="err" onClose={() => setSaveError('')}>{saveError}</AdminBanner>
        </div>
      )}

      <ProductForm
        key={product.id} // force remount on product change
        initialData={initialData}
        existingImages={existingImages}
        sourceTranslations={product.translations}
        onSubmit={handleSubmit}
        isSubmitting={isSubmitting}
        submitLabel="保存修改"
        onCancel={onCancel}
        ref={formRef}
      />
    </div>
  );
}

export default function AdminEditProduct() {
  const router = useRouter();
  const params = useParams();
  const productId = parseInt(params.id as string);
  const formRef = useRef<ProductFormHandle>(null);
  const close = () => router.push('/admin/products');
  const requestClose = () => {
    if (formRef.current) formRef.current.requestClose();
    else close();
  };
  return (
    <AdminDialog open placement="end" title="编辑产品" onClose={requestClose}>
      <ProductEditPanel
        productId={productId}
        onDone={() => router.push('/admin/products?updated=1')}
        onCancel={close}
        formRef={formRef}
      />
    </AdminDialog>
  );
}
