'use client';

import { useRef, useState, type Ref } from 'react';
import { useRouter } from 'next/navigation';
import { apiClient, ProductCreateRequest } from '@/lib/api';
import { invalidateCatalogCache } from '@/lib/catalog';
import { useAuth } from '@/lib/auth';
import { toPayload } from '@/lib/product-form-mapping';
import ProductForm, { ProductFormData, type ProductFormHandle } from '@/components/admin/ProductForm';
import AdminDialog from '@/components/admin/AdminDialog';
import { adminErrorStyle } from '@/lib/admin-theme';

export function ProductCreatePanel({
  onDone,
  onCancel,
  formRef,
}: {
  onDone: () => void;
  onCancel: () => void;
  formRef?: Ref<ProductFormHandle>;
}) {
  const { user } = useAuth();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (data: ProductFormData, uploadedUrls: string[]) => {
    // 契约里 `creator` 是 `@NotBlank`（后端文案「创建人不能为空」），而表单没有这一项，
    // 取当前登录管理员的名字。此前写的是 `data.creator || user?.name`，它可能是 `undefined`
    // —— `JSON.stringify` 会把值为 undefined 的键**整个丢掉**，后端于是返回 400。
    // 这条路径是 OP-77 把类型换成契约派生后 `tsc` 暴露出来的（手写类型当时声明的是可选）。
    //
    // 取"显式中断"而不是兜一个占位名：占位名会把"不知道是谁创建的"静默写进数据里，
    // 而这类脏数据事后无法还原。
    const creator = data.creator || user?.name;
    if (!creator) {
      setError('无法确定创建人（登录信息缺失），请重新登录后再试');
      return;
    }

    setIsSubmitting(true);
    setError('');
    try {
      // B11：名称/描述不再是扁平双语字段，`...data` 展开会把 `translations`（表单模型）
      // 原样塞进请求体——那是**本地表单形状**，不是契约里的 `Record<lang, {name,description}>`。
      // 必须经 `toPayload` 折成契约形状（且只带用户碰过的语言）。故这里逐字段显式构造。
      // T05 新维度：表单模型 → 契约形状。
      // `|| undefined` / `length > 0 ? ... : undefined` 不是"偷懒省略"，而是两种**语义不同**的
      // 空值表达：创建时"没填"就该整个键不出现（后端按 null 处理），发 0/'' 会被当成真值。
      // 尤其是 `variants`：**空数组会被后端 400 拒绝**（实体不变量"每产品至少 1 个变体"），
      // 所以空时必须省略该键，而不是发 `[]`。
      const payload: ProductCreateRequest = {
        companyCode: data.companyCode,
        installationMethod: data.installationMethod,
        material: data.material,
        seriesId: data.seriesId,
        subtype: data.subtype,
        status: data.status,
        creator,
        remark: data.remark,
        imagePaths: uploadedUrls,
        shtModel: data.shtModel || undefined,
        categoryId: data.categoryId || undefined,
        styleId: data.styleId || undefined,
        materialCodes: data.materialCodes,
        finishCodes: data.finishCodes,
        variants: data.variants && data.variants.length > 0 ? data.variants : undefined,
        ...toPayload(data.translations),
      };
      const response = await apiClient.createProduct(payload);
      if (response.success) {
        invalidateCatalogCache();
        onDone();
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div>
      <p className="mb-3 text-xs" style={{ color: 'var(--muted)' }}>填写基本信息后保存。创建后会出现在产品列表中。</p>
      {error && <div className="mb-3 rounded-2xl p-3 text-sm" style={adminErrorStyle}>{error}</div>}

      <ProductForm
        onSubmit={handleSubmit}
        isSubmitting={isSubmitting}
        submitLabel="保存"
        onCancel={onCancel}
        ref={formRef}
      />
    </div>
  );
}

export default function AdminAddProduct() {
  const router = useRouter();
  const formRef = useRef<ProductFormHandle>(null);
  const close = () => router.push('/admin/products');
  const requestClose = () => {
    if (formRef.current) formRef.current.requestClose();
    else close();
  };
  return (
    <AdminDialog open placement="end" title="新增产品" onClose={requestClose}>
      <ProductCreatePanel onDone={() => router.push('/admin/products?created=1')} onCancel={close} formRef={formRef} />
    </AdminDialog>
  );
}
