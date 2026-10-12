'use client';

import { useState, useEffect, useRef } from 'react';
import FileUpload, { FileUploadRef, type UploadedFile } from '@/components/FileUpload';
import { apiClient } from '@/lib/api';
import { translationEntry, type Translations } from '@/lib/translations';
import TranslationsPanel from '@/components/admin/TranslationsPanel';
import {
  PRODUCT_FIELDS,
  PRODUCT_PRIMARY_FIELD,
  NO_TAXONOMY_ID,
  emptyVariantRow,
  normalizeDimensions,
  toDimensionNumber,
  toForm,
  validate as validateTranslations,
  validateVariants,
  type ProductDimensionForm,
  type ProductForm as ProductTranslationForm,
  type ProductVariantFormRow,
} from '@/lib/product-form-mapping';
import { adminTextSecondary, adminTextMuted } from '@/lib/admin-theme';
import { QuestionMarkCircle } from '@/components/icons';

/**
 * 下拉值需要转成数字的字段（`<select>` 的 `value` 恒为字符串）。
 * 「未选择」统一落成 **0**——与 `NO_TAXONOMY_ID`、后端 `categoryId=0 → 清除` 同一口径。
 */
const NUMERIC_SELECT_FIELDS = new Set(['seriesId', 'categoryId', 'styleId']);

/**
 * 产品表单模型。
 *
 * 维度字段（`shtModel` / `categoryId` / `styleId` / `materialCodes` / `finishCodes` /
 * `variants`）直接继承 `ProductDimensionForm`——它的 `variants` 又直接引用契约里的
 * `ProductVariantRequest`。**不在这里手抄一遍形状**：手抄的副本会与契约漂移，而漂移的
 * 表现是"前端能填、后端收不到"（`tsc` 因为类型是手写的而一路放行）。
 */
export interface ProductFormData extends ProductDimensionForm {
  companyCode: string;
  installationMethod: string;
  material: string;
  seriesId: number;
  subtype: string;
  status: string;
  creator?: string;
  remark?: string;
  /**
   * B11：10 语言译文表单模型（名称 + 描述）。名称/描述不再有扁平双语字段——
   * 旧的 `nameCn`/`nameEn`/`descriptionCn`/`descriptionEn` 在后端 DTO 里已删除，
   * 表单若还发它们会被静默忽略（`tsc` 又因本地手写类型而放行，是"编译过、运行不对"的口子）。
   */
  translations: ProductTranslationForm;
}

interface Props {
  initialData?: ProductFormData;
  existingImages?: string[];
  /**
   * 实体的**原始**译文（只读）：仅供面板显示校对状态徽章（草稿/已校对）。
   * 表单模型只带字段值、不带校对状态，故徽章需要这份原始数据；新建时可不传。
   */
  sourceTranslations?: Translations;
  onSubmit: (data: ProductFormData, uploadedUrls: string[]) => Promise<void>;
  isSubmitting?: boolean;
  submitLabel?: string;
}

export default function ProductForm({ initialData, existingImages = [], sourceTranslations, onSubmit, isSubmitting = false, submitLabel = '保存' }: Props) {
  const fileUploadRef = useRef<FileUploadRef>(null);
  const [formData, setFormData] = useState<ProductFormData>(initialData || {
    companyCode: '', installationMethod: '', material: '', seriesId: 0, subtype: '',
    status: '正常', remark: '', translations: toForm(null),
    // T05 新维度初值：型号空、类目/风格"未选择"、多选为空、变体空（由用户按需添加）
    shtModel: '', categoryId: NO_TAXONOMY_ID, styleId: NO_TAXONOMY_ID,
    materialCodes: [], finishCodes: [], variants: [],
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [uploadedImageUrls, setUploadedImageUrls] = useState<string[]>(existingImages);
  const [uploadedFiles, setUploadedFiles] = useState<UploadedFile[]>([]);
  const [seriesOptions, setSeriesOptions] = useState<{ id: number; name: string }[]>([]);
  const [materialOptions, setMaterialOptions] = useState<{ code: string; name: string }[]>([]);
  const [installOptions, setInstallOptions] = useState<{ code: string; name: string }[]>([]);
  // T03 的三个新字典：类目 / 风格系列（id 维度）与表面处理（code 维度）。
  const [categoryOptions, setCategoryOptions] = useState<{ id: number; label: string }[]>([]);
  const [styleOptions, setStyleOptions] = useState<{ id: number; label: string }[]>([]);
  const [finishOptions, setFinishOptions] = useState<{ code: string; label: string }[]>([]);

  const initRef = useRef(false);
  useEffect(() => { if (initialData && !initRef.current) { setFormData(initialData); setUploadedImageUrls(existingImages); initRef.current = true; } }, []);

  useEffect(() => {
    // B11：系列名已迁到翻译表，下拉标签按数据口径取中文名（缺则回退 slug）。
    apiClient.getSeries().then(res => { if (res.success && res.data) { const list = res.data.map(s => ({ id: s.id, name: translationEntry(s.translations, 'zh')?.name || s.slug })); setSeriesOptions(list); /* `list[0]!`：上面的 `list.length > 0` 已保证存在（非空断言在此是事实）。 */ if (list.length > 0 && !initialData?.seriesId) setFormData(prev => ({ ...prev, seriesId: list[0]!.id })); } }).catch(err => console.error('Failed to load series:', err));
    apiClient.getMaterials().then(res => { if (res.success && res.data) setMaterialOptions(res.data as { code: string; name: string }[]); }).catch(err => console.error('Failed to load materials:', err));
    apiClient.getInstallationMethods().then(res => { if (res.success && res.data) setInstallOptions(res.data as { code: string; name: string }[]); }).catch(err => console.error('Failed to load install methods:', err));
    // 类目 / 风格系列：名称同样在翻译表里，下拉标签按数据口径取中文名（缺则回退 code）。
    apiClient.getProductCategories().then(res => { if (res.success && res.data) setCategoryOptions(res.data.map(c => ({ id: c.id, label: translationEntry(c.translations, 'zh')?.name || c.code }))); }).catch(err => console.error('Failed to load categories:', err));
    apiClient.getProductStyles().then(res => { if (res.success && res.data) setStyleOptions(res.data.map(s => ({ id: s.id, label: translationEntry(s.translations, 'zh')?.name || s.code }))); }).catch(err => console.error('Failed to load styles:', err));
    apiClient.getSurfaceFinishes().then(res => { if (res.success && res.data) setFinishOptions(res.data.map(f => ({ code: f.code, label: translationEntry(f.translations, 'zh')?.name || f.code }))); }).catch(err => console.error('Failed to load surface finishes:', err));
  }, []);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: NUMERIC_SELECT_FIELDS.has(name) ? (value ? parseInt(value) : 0) : value }));
    if (errors[name]) setErrors(prev => { const n = { ...prev }; delete n[name]; return n; });
  };

  /**
   * 变体相关错误整组清掉：改动任一行后旧错误可能已不成立，留着红字会让人以为改错了。
   * 只清 `variants.*`，其余字段的错误（如产品编码重复）保持不动。
   */
  const clearVariantErrors = () => setErrors(prev => {
    const next: Record<string, string> = {};
    for (const [key, value] of Object.entries(prev)) {
      if (key.startsWith('variants.')) continue;
      next[key] = value;
    }
    return next;
  });

  /** 更新某一行变体（返回新数组，不改原对象）。 */
  const updateVariantRow = (index: number, patch: Partial<ProductVariantFormRow>) => {
    setFormData(prev => {
      const rows = [...(prev.variants ?? [])];
      rows[index] = { ...rows[index], ...patch };
      return { ...prev, variants: rows };
    });
    clearVariantErrors();
  };

  /**
   * 把某一行设为默认变体：**整表唯一**。
   * 用单选按钮而不是复选：后端只认一个默认（详情页默认选中它），多选状态是表达不了的。
   */
  const setDefaultVariant = (index: number) => {
    setFormData(prev => ({
      ...prev,
      variants: (prev.variants ?? []).map((row, i) => ({ ...row, isDefault: i === index })),
    }));
    clearVariantErrors();
  };

  const addVariantRow = () => setFormData(prev => ({
    ...prev,
    variants: [...(prev.variants ?? []), emptyVariantRow()],
  }));

  const removeVariantRow = (index: number) => {
    setFormData(prev => ({ ...prev, variants: (prev.variants ?? []).filter((_, i) => i !== index) }));
    clearVariantErrors();
  };

  /** 多选开关（材质 / 表面处理）：值都是字典 code，顺序即展示顺序。 */
  const toggleCode = (field: 'materialCodes' | 'finishCodes', code: string) => {
    setFormData(prev => {
      const current = prev[field] ?? [];
      const next = current.includes(code) ? current.filter(c => c !== code) : [...current, code];
      return { ...prev, [field]: next };
    });
  };

  const handleCompanyCodeBlur = async () => {
    const code = formData.companyCode.trim(); if (!code || (initialData && code === initialData.companyCode)) return;
    try { const res = await apiClient.checkCompanyCodeExists(code); if (res.success && res.data) setErrors(prev => ({ ...prev, companyCode: '该产品编码已存在' })); else setErrors(prev => { const n = { ...prev }; delete n.companyCode; return n; }); } catch {}
  };

  const handleUploadReady = (newFiles: UploadedFile[]) => {
    const newUrls = newFiles.map((f) => f.fileUrl || f.url).filter((u): u is string => Boolean(u));
    setUploadedImageUrls(prev => [...prev, ...newUrls]);
    setUploadedFiles(prev => [...prev, ...newFiles]);
  };

  const removeImage = async (index: number) => {
    const targetUrl = uploadedImageUrls[index];
    // 越界（例如列表已在别处变短）时无事可做——旧写法会拿 `undefined` 去 `includes`/`filter`，
    // 把最后一项也一并误删（`(f.fileUrl || f.url) !== undefined` 对每个元素都为真）。
    if (targetUrl === undefined) return;
    if (!existingImages.includes(targetUrl)) {
      const file = uploadedFiles.find((f) => (f.fileUrl || f.url) === targetUrl);
      if (file?.id) { try { await apiClient.deleteFile(file.id); } catch { console.error('Failed to delete file:', file.id); } }
    }
    setUploadedImageUrls(prev => prev.filter((_, i) => i !== index));
    setUploadedFiles(prev => prev.filter((f) => (f.fileUrl || f.url) !== targetUrl));
  };

  const moveImage = (from: number, to: number) => {
    setUploadedImageUrls(prev => {
      const arr = [...prev];
      const [m] = arr.splice(from, 1);
      // 越界时 `splice` 返回空数组 ⇒ `m` 为 undefined，此时原样返回（旧写法会把 undefined 插回列表）。
      if (m === undefined) return prev;
      arr.splice(to, 0, m);
      return arr;
    });
  };

  const setPrimary = (index: number) => {
    setUploadedImageUrls(prev => {
      const arr = [...prev];
      const [m] = arr.splice(index, 1);
      if (m === undefined) return prev;
      arr.unshift(m);
      return arr;
    });
  };

  const validate = (): boolean => {
    const errs: Record<string, string> = {};
    if (!formData.companyCode.trim()) errs.companyCode = '请输入产品编码';
    if (!formData.installationMethod.trim()) errs.installationMethod = '请选择安装方式';
    if (!formData.material.trim()) errs.material = '请选择材质';
    if (!formData.seriesId) errs.seriesId = '请选择产品系列';
    if (!formData.subtype.trim()) errs.subtype = '请输入子类型';
    // 多语言主字段校验（产品创建要求 zh + en 名称都非空）。错误键为 `${lang}.${field}`，
    // 与 TranslationsPanel 读取的键一致，可直接共用同一个 errors 对象。
    Object.assign(errs, validateTranslations(formData.translations));
    // T05：变体非空行的规格必填 + 整表最多一个默认变体（错误键 `variants.<i>.sizeText`）。
    Object.assign(errs, validateVariants(formData.variants ?? []));
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault(); if (!validate()) return;
    try {
      // T05：新维度先归一（丢空变体行、去重 code、重排 sortOrder）再交给页面拼 payload。
      // 归一放在组件里而不是各页面：两个页面共用本组件，放这里就不会"改一边忘一边"。
      const cleaned: ProductFormData = { ...formData, ...normalizeDimensions(formData) };
      let finalUrls = [...uploadedImageUrls];
      if (fileUploadRef.current) { const pending = await fileUploadRef.current.uploadFiles(); if (pending.length > 0) { const pendingUrls = pending.map((f) => f.fileUrl || f.url).filter((u): u is string => Boolean(u)); finalUrls = [...finalUrls, ...pendingUrls]; setUploadedImageUrls(finalUrls); setUploadedFiles(prev => [...prev, ...pending]); } }
      await onSubmit(cleaned, finalUrls);
    } catch (err) { setErrors(prev => ({ ...prev, general: err instanceof Error ? err.message : '操作失败' })); }
  };

  const inputStyle = (field: string): React.CSSProperties => ({ background: 'var(--admin-bg-hover)', border: `1px solid ${errors[field] ? 'rgba(239,68,68,0.4)' : 'var(--admin-border)'}`, color: 'var(--admin-text)' });

  /** 变体行内的输入框：底色比行底色更浅一层，避免"输入框和行糊在一起"。 */
  const variantInputStyle = (field: string): React.CSSProperties => ({ background: 'var(--admin-bg)', border: `1px solid ${errors[field] ? 'rgba(239,68,68,0.4)' : 'var(--admin-border)'}`, color: 'var(--admin-text)' });

  return (
    <div className="admin-card p-6">
      {errors.general && <div className="p-4 rounded-2xl text-sm flex items-center gap-2 mb-6" style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.2)', color: '#fca5a5' }}><QuestionMarkCircle size={16} className="flex-shrink-0" />{errors.general}</div>}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Image Upload — drag-reorder + primary marker */}
        <div>
          <label className="text-sm font-medium mb-2 block" style={adminTextSecondary}>产品图片 <span className="font-normal" style={adminTextMuted}>(拖拽排序，第一张为主图)</span></label>
          <FileUpload ref={fileUploadRef} businessType="products" businessId={`temp_${Date.now()}`} accept="image/*" maxSize={10 * 1024 * 1024} maxFiles={10} autoUpload={false} onUploadSuccess={handleUploadReady} onUploadError={(msg) => setErrors(prev => ({ ...prev, image: msg }))} />
          {errors.image && <p className="mt-1 text-sm" style={{ color: '#fca5a5' }}>{errors.image}</p>}
          {uploadedImageUrls.length > 0 && (
            <div className="mt-4">
              <div className="flex flex-wrap gap-3">
                {uploadedImageUrls.map((url, i) => (
                  <div key={`${url}-${i}`} className="relative group"
                    draggable onDragStart={e => e.dataTransfer.setData('text/plain', String(i))}
                    onDragOver={e => e.preventDefault()}
                    onDrop={e => { e.preventDefault(); const from = parseInt(e.dataTransfer.getData('text/plain')); if (from !== i) moveImage(from, i); }}>
                    <div className={`w-24 h-24 rounded-2xl overflow-hidden ${i === 0 ? 'ring-2 ring-blue-500 ring-offset-2 ring-offset-white' : ''}`}
                      style={{ border: i !== 0 ? '1px solid var(--admin-border)' : 'none' }}>
                      <img src={url} alt={`图片 ${i + 1}`} className="w-full h-full object-cover cursor-grab active:cursor-grabbing" loading="lazy" />
                    </div>
                    {/* 居中徽章：这里**刻意**用物理 left-1/2 而不是 start-1/2。
                        `left-1/2` + `-translate-x-1/2` 是物理居中，LTR/RTL 下都居中；
                        换成 start-1/2 后 RTL 会变成 right:50% 再向左平移自身宽度，
                        结果偏掉半个元素宽——方向类全量清扫时别把它一起改了。 */}
                    {i === 0 && <div className="absolute -top-1.5 left-1/2 -translate-x-1/2 px-2 py-0.5 text-[10px] font-semibold rounded-full bg-blue-500 text-white z-10">主图</div>}
                    <div className="absolute inset-0 flex items-center justify-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity rounded-2xl" style={{ background: 'rgba(0,0,0,0.5)' }}>
                      {i > 0 && <button type="button" onClick={(e) => { e.stopPropagation(); setPrimary(i); }} className="px-1.5 py-0.5 text-[10px] font-medium rounded-2xl cursor-pointer" style={{ background: '#2563eb', color: '#fff' }}>主图</button>}
                      <button type="button" onClick={(e) => { e.stopPropagation(); removeImage(i); }} className="px-1.5 py-0.5 text-[10px] font-medium rounded-2xl cursor-pointer" style={{ background: '#ef4444', color: '#fff' }}>删除</button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Form Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <label className="text-sm font-medium mb-2 block" style={adminTextSecondary}>产品编码 <span style={{ color: '#f87171' }}>*</span></label>
            <input type="text" name="companyCode" value={formData.companyCode} onChange={handleChange} className="w-full px-4 py-3 rounded-2xl text-sm transition-all duration-300" style={inputStyle('companyCode')} placeholder="请输入产品编码" disabled={isSubmitting} onFocus={e => e.currentTarget.style.borderColor = 'rgba(37,99,235,0.4)'} onBlur={e => { handleCompanyCodeBlur(); e.currentTarget.style.borderColor = errors.companyCode ? 'rgba(239,68,68,0.4)' : 'var(--admin-border)'; }} />
            {errors.companyCode && <p className="mt-1 text-sm" style={{ color: '#fca5a5' }}>{errors.companyCode}</p>}
          </div>
          <div>
            <label className="text-sm font-medium mb-2 block" style={adminTextSecondary}>尚宏堂型号</label>
            <input type="text" name="shtModel" value={formData.shtModel ?? ''} onChange={handleChange} className="w-full px-4 py-3 rounded-2xl text-sm transition-all duration-300" style={inputStyle('shtModel')} placeholder="供应商型号（可空，如 Q-139）" disabled={isSubmitting} onFocus={e => e.currentTarget.style.borderColor = 'rgba(37,99,235,0.4)'} onBlur={e => e.currentTarget.style.borderColor = 'var(--admin-border)'} />
          </div>
          <div>
            <label className="text-sm font-medium mb-2 block" style={adminTextSecondary}>安装方式 <span style={{ color: '#f87171' }}>*</span></label>
            <select name="installationMethod" value={formData.installationMethod} onChange={handleChange} className="w-full px-4 py-3 rounded-2xl text-sm transition-all duration-300" style={inputStyle('installationMethod')} disabled={isSubmitting} onFocus={e => e.currentTarget.style.borderColor = 'rgba(37,99,235,0.4)'} onBlur={e => e.currentTarget.style.borderColor = errors.installationMethod ? 'rgba(239,68,68,0.4)' : 'var(--admin-border)'}>
              <option value="" style={{ background: '#111118', color: '#f1f1f3' }}>请选择安装方式</option>
              {installOptions.map(o => <option key={o.code} value={o.code} style={{ background: '#111118', color: '#f1f1f3' }}>{o.name} ({o.code})</option>)}
            </select>
            {errors.installationMethod && <p className="mt-1 text-sm" style={{ color: '#fca5a5' }}>{errors.installationMethod}</p>}
          </div>
          <div>
            <label className="text-sm font-medium mb-2 block" style={adminTextSecondary}>材质 <span style={{ color: '#f87171' }}>*</span></label>
            <select name="material" value={formData.material} onChange={handleChange} className="w-full px-4 py-3 rounded-2xl text-sm transition-all duration-300" style={inputStyle('material')} disabled={isSubmitting} onFocus={e => e.currentTarget.style.borderColor = 'rgba(37,99,235,0.4)'} onBlur={e => e.currentTarget.style.borderColor = errors.material ? 'rgba(239,68,68,0.4)' : 'var(--admin-border)'}>
              <option value="" style={{ background: '#111118', color: '#f1f1f3' }}>请选择材质</option>
              {materialOptions.map(o => <option key={o.code} value={o.code} style={{ background: '#111118', color: '#f1f1f3' }}>{o.name} ({o.code})</option>)}
            </select>
            {errors.material && <p className="mt-1 text-sm" style={{ color: '#fca5a5' }}>{errors.material}</p>}
          </div>
          <div>
            <label className="text-sm font-medium mb-2 block" style={adminTextSecondary}>产品系列 <span style={{ color: '#f87171' }}>*</span></label>
            <select name="seriesId" value={formData.seriesId} onChange={handleChange} className="w-full px-4 py-3 rounded-2xl text-sm transition-all duration-300" style={inputStyle('seriesId')} disabled={isSubmitting} onFocus={e => e.currentTarget.style.borderColor = 'rgba(37,99,235,0.4)'} onBlur={e => e.currentTarget.style.borderColor = errors.seriesId ? 'rgba(239,68,68,0.4)' : 'var(--admin-border)'}>
              <option value="" style={{ background: '#111118', color: '#f1f1f3' }}>请选择产品系列</option>
              {seriesOptions.map(o => <option key={o.id} value={o.id} style={{ background: '#111118', color: '#f1f1f3' }}>{o.name}</option>)}
            </select>
            {errors.seriesId && <p className="mt-1 text-sm" style={{ color: '#fca5a5' }}>{errors.seriesId}</p>}
          </div>
          <div>
            <label className="text-sm font-medium mb-2 block" style={adminTextSecondary}>产品类目</label>
            <select name="categoryId" value={formData.categoryId ?? NO_TAXONOMY_ID} onChange={handleChange} className="w-full px-4 py-3 rounded-2xl text-sm transition-all duration-300" style={inputStyle('categoryId')} disabled={isSubmitting}>
              <option value={NO_TAXONOMY_ID} style={{ background: '#111118', color: '#f1f1f3' }}>未选择</option>
              {categoryOptions.map(o => <option key={o.id} value={o.id} style={{ background: '#111118', color: '#f1f1f3' }}>{o.label}</option>)}
            </select>
          </div>
          <div>
            <label className="text-sm font-medium mb-2 block" style={adminTextSecondary}>风格系列</label>
            <select name="styleId" value={formData.styleId ?? NO_TAXONOMY_ID} onChange={handleChange} className="w-full px-4 py-3 rounded-2xl text-sm transition-all duration-300" style={inputStyle('styleId')} disabled={isSubmitting}>
              <option value={NO_TAXONOMY_ID} style={{ background: '#111118', color: '#f1f1f3' }}>未选择</option>
              {styleOptions.map(o => <option key={o.id} value={o.id} style={{ background: '#111118', color: '#f1f1f3' }}>{o.label}</option>)}
            </select>
            {/* 「风格系列」与上面的「产品系列」是两个正交维度：后者是拉手**结构**系列，
                前者是营销**风格**系列。名字像，含义完全不同，别合并。 */}
            <p className="mt-1 text-xs" style={adminTextMuted}>营销风格维度，与上面的「产品系列」（结构系列）互相独立</p>
          </div>
          <div>
            <label className="text-sm font-medium mb-2 block" style={adminTextSecondary}>子类型 <span style={{ color: '#f87171' }}>*</span></label>
            <input type="text" name="subtype" value={formData.subtype} onChange={handleChange} className="w-full px-4 py-3 rounded-2xl text-sm transition-all duration-300" style={inputStyle('subtype')} placeholder="请输入子类型" disabled={isSubmitting} onFocus={e => e.currentTarget.style.borderColor = 'rgba(37,99,235,0.4)'} onBlur={e => e.currentTarget.style.borderColor = errors.subtype ? 'rgba(239,68,68,0.4)' : 'var(--admin-border)'} />
            {errors.subtype && <p className="mt-1 text-sm" style={{ color: '#fca5a5' }}>{errors.subtype}</p>}
          </div>
          <div>
            <label className="text-sm font-medium mb-2 block" style={adminTextSecondary}>状态</label>
            <select name="status" value={formData.status} onChange={handleChange} className="w-full px-4 py-3 rounded-2xl text-sm transition-all duration-300" style={{ background: 'var(--admin-bg-hover)', border: '1px solid var(--admin-border)', color: 'var(--admin-text)' }} disabled={isSubmitting}>
              <option value="正常" style={{ background: '#111118', color: '#f1f1f3' }}>正常</option>
              <option value="停用" style={{ background: '#111118', color: '#f1f1f3' }}>停用</option>
            </select>
          </div>
        </div>

        {/* 材质 / 表面处理：SPU 级多对多（复合材质、多值表面处理各挂多条）。
            与上面的「材质」单选不同：那个是遗留列 products.material（NOT NULL，回滚窗口内保留），
            这里的多选才是筛选维度真正用的关系表。 */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <label className="text-sm font-medium mb-2 block" style={adminTextSecondary}>材质（多选）</label>
            <div className="flex flex-wrap gap-2">
              {materialOptions.length === 0
                ? <span className="text-xs" style={adminTextMuted}>暂无可选材质，请先在字典管理中添加</span>
                : materialOptions.map(o => {
                  const active = (formData.materialCodes ?? []).includes(o.code);
                  return (
                    <button key={o.code} type="button" disabled={isSubmitting} onClick={() => toggleCode('materialCodes', o.code)}
                      className="px-3 py-1.5 text-xs font-medium rounded-2xl transition-colors cursor-pointer disabled:cursor-not-allowed"
                      style={active ? { background: '#18181b', color: '#fff' } : { background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>
                      {o.name} ({o.code})
                    </button>
                  );
                })}
            </div>
          </div>
          <div>
            <label className="text-sm font-medium mb-2 block" style={adminTextSecondary}>表面处理（多选）</label>
            <div className="flex flex-wrap gap-2">
              {finishOptions.length === 0
                ? <span className="text-xs" style={adminTextMuted}>暂无可选表面处理，请先在字典管理中添加</span>
                : finishOptions.map(o => {
                  const active = (formData.finishCodes ?? []).includes(o.code);
                  return (
                    <button key={o.code} type="button" disabled={isSubmitting} onClick={() => toggleCode('finishCodes', o.code)}
                      className="px-3 py-1.5 text-xs font-medium rounded-2xl transition-colors cursor-pointer disabled:cursor-not-allowed"
                      style={active ? { background: '#18181b', color: '#fff' } : { background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>
                      {o.label} ({o.code})
                    </button>
                  );
                })}
            </div>
          </div>
        </div>

        {/* 规格变体（SKU）：维度 = 规格/尺寸 × 安装方式。材质与表面处理**不下沉**到 SKU
            （源数据没有"哪些规格×颜色是有效组合"的信息，强行展开等于造数据）。 */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <label className="text-sm font-medium" style={adminTextSecondary}>规格变体（SKU）</label>
            <button type="button" onClick={addVariantRow} disabled={isSubmitting}
              className="px-3 py-1.5 text-xs font-medium rounded-2xl transition-colors cursor-pointer disabled:cursor-not-allowed"
              style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>+ 添加规格</button>
          </div>
          <p className="text-xs mb-3" style={adminTextMuted}>
            每行一个规格。默认变体是详情页默认选中的那个（整表最多一个，都不勾则第一行兜底）。
            全部留空 = 不创建变体；一旦创建，至少要有 1 行。
          </p>
          {errors['variants.default'] && <p className="mb-2 text-sm" style={{ color: '#fca5a5' }}>{errors['variants.default']}</p>}
          {(formData.variants ?? []).length === 0
            ? <p className="text-sm" style={adminTextMuted}>暂无规格变体</p>
            : (
              <div className="space-y-3">
                {(formData.variants ?? []).map((row, index) => (
                  <div key={index} className="p-3 rounded-2xl" style={{ background: 'var(--admin-bg-hover)', border: '1px solid var(--admin-border)' }}>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                      <div className="col-span-2 md:col-span-1">
                        <label className="text-xs block mb-1" style={adminTextMuted}>规格 <span style={{ color: '#f87171' }}>*</span></label>
                        <input type="text" value={row.sizeText ?? ''} onChange={e => updateVariantRow(index, { sizeText: e.target.value })}
                          className="w-full px-3 py-2 rounded-2xl text-sm" style={variantInputStyle(`variants.${index}.sizeText`)}
                          placeholder="如 2.4M" disabled={isSubmitting} />
                        {errors[`variants.${index}.sizeText`] && <p className="mt-1 text-xs" style={{ color: '#fca5a5' }}>{errors[`variants.${index}.sizeText`]}</p>}
                      </div>
                      {([['lengthMm', '长(mm)'], ['widthMm', '宽(mm)'], ['heightMm', '高(mm)'], ['thicknessMm', '厚(mm)']] as const).map(([field, label]) => (
                        <div key={field}>
                          <label className="text-xs block mb-1" style={adminTextMuted}>{label}</label>
                          <input type="number" min={0} value={row[field] ?? ''} onChange={e => updateVariantRow(index, { [field]: toDimensionNumber(e.target.value) })}
                            className="w-full px-3 py-2 rounded-2xl text-sm" style={variantInputStyle(`variants.${index}.${field}`)}
                            placeholder="可空" disabled={isSubmitting} />
                        </div>
                      ))}
                      <div className="col-span-2">
                        <label className="text-xs block mb-1" style={adminTextMuted}>安装方式</label>
                        <select value={row.installMethodCode ?? ''} onChange={e => updateVariantRow(index, { installMethodCode: e.target.value })}
                          className="w-full px-3 py-2 rounded-2xl text-sm" style={variantInputStyle(`variants.${index}.installMethodCode`)} disabled={isSubmitting}>
                          <option value="" style={{ background: '#111118', color: '#f1f1f3' }}>沿用产品安装方式</option>
                          {installOptions.map(o => <option key={o.code} value={o.code} style={{ background: '#111118', color: '#f1f1f3' }}>{o.name} ({o.code})</option>)}
                        </select>
                      </div>
                    </div>
                    <div className="flex items-center gap-4 mt-3">
                      <label className="inline-flex items-center gap-2 text-xs cursor-pointer" style={adminTextSecondary}>
                        <input type="radio" name="variantDefault" checked={row.isDefault === true} onChange={() => setDefaultVariant(index)} disabled={isSubmitting} className="cursor-pointer" />
                        默认变体
                      </label>
                      <button type="button" onClick={() => removeVariantRow(index)} disabled={isSubmitting}
                        className="ms-auto px-2.5 py-1 text-xs rounded-2xl cursor-pointer hover:bg-[rgba(239,68,68,0.08)] hover:text-[#ef4444] text-[var(--admin-text-muted)]">删除该规格</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
        </div>

        {/* 多语言内容（10 语言）：名称 + 描述。取代旧的固定中/英双语输入。 */}
        <TranslationsPanel
          fields={PRODUCT_FIELDS}
          primaryField={PRODUCT_PRIMARY_FIELD}
          value={formData.translations}
          onChange={(next) => setFormData((prev) => ({ ...prev, translations: next }))}
          sourceTranslations={sourceTranslations}
          errors={errors}
          requiredLangs={['zh', 'en']}
          disabled={isSubmitting}
        />
        <div>
          <label className="text-sm font-medium mb-2 block" style={adminTextSecondary}>备注</label>
          <textarea name="remark" value={formData.remark || ''} onChange={handleChange} rows={4} className="w-full px-4 py-3 rounded-2xl text-sm transition-all duration-300 resize-none" style={{ background: 'var(--admin-bg-hover)', border: '1px solid var(--admin-border)', color: 'var(--admin-text)' }} placeholder="请输入备注信息" disabled={isSubmitting} />
        </div>
        <div className="flex justify-end gap-4 pt-4">
          <button type="button" onClick={() => window.history.back()} className="px-6 py-3 rounded-2xl transition-colors cursor-pointer" style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>取消</button>
          <button type="submit" disabled={isSubmitting} className="px-6 py-3 rounded-2xl font-medium transition-all duration-300 cursor-pointer" style={isSubmitting ? { background: 'var(--admin-bg-hover)', color: 'var(--admin-text-muted)', cursor: 'not-allowed' } : { background: '#18181b', color: '#fff' }}>{isSubmitting ? '提交中...' : submitLabel}</button>
        </div>
      </form>
    </div>
  );
}
