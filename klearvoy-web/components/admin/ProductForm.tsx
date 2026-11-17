'use client';

import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import FileUpload, { FileUploadRef, type UploadedFile } from '@/components/FileUpload';
import { apiClient } from '@/lib/api';
import { type Translations } from '@/lib/translations';
import TranslationsPanel from '@/components/admin/TranslationsPanel';
import { useProductFormOptions } from '@/components/admin/product-form/useProductFormOptions';
import {
  PRODUCT_FIELDS,
  PRODUCT_PRIMARY_FIELD,
  PRODUCT_SCALAR_LIMITS,
  NO_TAXONOMY_ID,
  alignMaterialSelection,
  emptyVariantRow,
  materialSelectionAfterPrimaryChange,
  materialSelectionAfterToggle,
  normalizeDimensions,
  toDimensionNumber,
  toForm,
  validate as validateTranslations,
  validateInstallMethodCodes,
  validateScalarLengths,
  validateVariants,
  type ProductDimensionForm,
  type ProductForm as ProductTranslationForm,
  type ProductVariantFormRow,
} from '@/lib/product-form-mapping';
import { adminDangerText, adminErrorStyle, adminOptionStyle, adminTextMuted, adminTextSecondary } from '@/lib/admin-theme';
import { QuestionMarkCircle } from '@/components/icons';

/**
 * 下拉值需要转成数字的字段（`<select>` 的 `value` 恒为字符串）。
 * 「未选择」统一落成 **0**——与 `NO_TAXONOMY_ID`、后端 `categoryId=0 → 清除` 同一口径。
 */
const NUMERIC_SELECT_FIELDS = new Set(['seriesId', 'categoryId', 'styleId']);

/** 与产品创建/更新的 `@Size(max = ContentLimits.TEXT)` 一致。列是 TEXT，库里可以比这更长。 */
const REMARK_MAX = 16_383;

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
  /** 抽屉里取消应关掉面板。不传时仍走浏览器返回。 */
  onCancel?: () => void;
}

export type ProductFormTab = 'basic' | 'images' | 'specs' | 'i18n';

export type ProductFormHandle = {
  /** 取消、关闭、遮罩和 Escape 都走这里：有改动先确认。 */
  requestClose: () => void;
};

const TAB_LABEL: Record<ProductFormTab, string> = {
  basic: '基本信息',
  images: '图片',
  specs: '规格',
  i18n: '翻译',
};

function tabOfError(key: string): ProductFormTab | null {
  if (key === 'image' || key.startsWith('image')) return 'images';
  if (key.startsWith('variants')) return 'specs';
  if (/^[a-z]{2}\./.test(key)) return 'i18n';
  if (['companyCode', 'shtModel', 'subtype', 'installationMethod', 'material', 'seriesId', 'categoryId', 'styleId', 'status', 'remark'].includes(key)) return 'basic';
  return null;
}

const ProductForm = forwardRef<ProductFormHandle, Props>(function ProductForm({ initialData, existingImages = [], sourceTranslations, onSubmit, isSubmitting = false, submitLabel = '保存', onCancel }, ref) {
  const fileUploadRef = useRef<FileUploadRef>(null);
  const [formData, setFormData] = useState<ProductFormData>(() => alignMaterialSelection(initialData || {
    companyCode: '', installationMethod: '', material: '', seriesId: 0, subtype: '',
    status: '正常', remark: '', translations: toForm(null),
    // T05 新维度初值：型号空、类目/风格"未选择"、多选为空、变体空（由用户按需添加）
    shtModel: '', categoryId: NO_TAXONOMY_ID, styleId: NO_TAXONOMY_ID,
    materialCodes: [], finishCodes: [], variants: [],
  }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [tab, setTab] = useState<ProductFormTab>('basic');
  const [askDiscard, setAskDiscard] = useState(false);
  const [uploadedImageUrls, setUploadedImageUrls] = useState<string[]>(existingImages);
  const [uploadedFiles, setUploadedFiles] = useState<UploadedFile[]>([]);
  // 取消时的脏值判断：首帧快照（编辑态 = initialData / existingImages；新建态 = 空表单）。
  // 用快照而不是逐字段 flag，是因为表单同时被 10 处不同 handler 修改（输入 / 变体 / 译文 / 图片），
  // 逐处打标迟早漏一处，而漏掉的那处恰好就是用户改了却静默丢失的地方。
  const initialSnapshotRef = useRef<string>('');
  if (!initialSnapshotRef.current) {
    initialSnapshotRef.current = JSON.stringify({ form: formData, images: uploadedImageUrls });
  }
  const requestClose = useCallback(() => {
    const dirty = JSON.stringify({ form: formData, images: uploadedImageUrls }) !== initialSnapshotRef.current;
    if (dirty) {
      setAskDiscard(true);
      return;
    }
    if (onCancel) onCancel();
    else window.history.back();
  }, [formData, uploadedImageUrls, onCancel]);
  useImperativeHandle(ref, () => ({ requestClose }), [requestClose]);
  // `uploadedImageUrls` 的同步镜像。提交时要拿"上传刚完成、但 state 还没重渲染"的那批地址，
  // 只能读 ref（`handleUploadReady` 每次追加都同步写它）。
  const uploadedImageUrlsRef = useRef<string[]>(existingImages);
  // KV-31：上传阶段的本地提交锁（父级 isSubmitting 只覆盖 onSubmit 之后的阶段）。
  const submittingRef = useRef(false);
  const [uploading, setUploading] = useState(false);
  // 6 个下拉字典（系列 / 材质 / 安装方式 / 类目 / 风格 / 表面处理）连同"加载中/加载失败"
  // 一起由 hook 持有：它们本是同一件事的 6 个实例，摊在这里只会让加字典要改三处。
  const {
    seriesOptions,
    materialOptions,
    installOptions,
    categoryOptions,
    styleOptions,
    finishOptions,
    loadingOptions,
    optionsError,
    defaultSeriesId,
  } = useProductFormOptions();

  /**
   * 字典是否**成功**加载完成。只有这时"某个 code 不在选项里"才等价于"该 code 已失效"；
   * 加载中 / 加载失败时选项列表是空的，把空列表当判据会把所有历史值误判成失效。
   */
  const optionsReady = !loadingOptions && optionsError === '';

  const initRef = useRef(false);
  useEffect(() => {
    if (initialData && !initRef.current) {
      // 只填过必填下拉、关联表仍空的旧数据：打开时就把下拉 code 并进多选，芯片与星号对齐。
      setFormData(alignMaterialSelection(initialData));
      setUploadedImageUrls(existingImages);
      uploadedImageUrlsRef.current = existingImages;
      initRef.current = true;
    }
  }, []);

  // `uploadedImageUrls` 的其他改动（删除 / 拖拽排序 / 设为主图）都只走 state，这里把镜像跟上。
  // `handleUploadReady` 例外：它**同步**写 ref（提交时要在 await 之后立刻读到，不能等渲染）。
  useEffect(() => { uploadedImageUrlsRef.current = uploadedImageUrls; }, [uploadedImageUrls]);

  // 默认系列只补在新建上：后端创建要求 seriesId 非空。
  // 编辑态 seriesId 为 0 表示「没有结构系列」。这里若填上列表第一条，保存会把它写回去
  // （更新接口 seriesId 非 null 即 setSeries，且没有清空哨兵）。
  const isCreate = initialData == null;
  useEffect(() => {
    if (!isCreate || defaultSeriesId === null) return;
    setFormData(prev => (prev.seriesId ? prev : { ...prev, seriesId: defaultSeriesId }));
  }, [defaultSeriesId, isCreate]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    if (name === 'material') {
      // 星号下拉是主材质：立刻并进 materialCodes，芯片跟着亮，避免只填下拉却以为公开筛得到。
      setFormData(prev => ({
        ...prev,
        ...materialSelectionAfterPrimaryChange(prev.materialCodes, prev.material, value),
      }));
    } else {
      setFormData(prev => ({ ...prev, [name]: NUMERIC_SELECT_FIELDS.has(name) ? (value ? parseInt(value) : 0) : value }));
    }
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
      if (field === 'materialCodes') {
        // 下拉跟着多选第一条。取消最后一颗芯片会清空星号下拉，提交校验会要求重选。
        return { ...prev, ...materialSelectionAfterToggle(prev.materialCodes, code) };
      }
      const current = prev[field] ?? [];
      const next = current.includes(code) ? current.filter(c => c !== code) : [...current, code];
      return { ...prev, [field]: next };
    });
  };

  /**
   * 产品编码唯一性即时校验。
   *
   * 序号 `codeCheckSeq` 用来丢弃过期响应：用户快速改两次编码时，先发的请求可能后到，
   * 把「已存在」的红字留在**当前**编码上。每次请求自增序号，回来时不是最新就直接忽略。
   * 请求本身失败（网络 / 5xx）不能静默：用户会误以为"编码可用"，保存时才被后端打回。
   */
  const codeCheckSeq = useRef(0);
  const handleCompanyCodeBlur = async () => {
    const code = formData.companyCode.trim();
    if (!code || (initialData && code === initialData.companyCode)) return;
    const seq = ++codeCheckSeq.current;
    try {
      const res = await apiClient.checkCompanyCodeExists(code);
      if (seq !== codeCheckSeq.current) return;
      if (res.success && res.data) {
        setErrors(prev => ({ ...prev, companyCode: '该产品编码已存在' }));
      } else if (!res.success) {
        setErrors(prev => ({ ...prev, companyCode: '暂无法校验编码是否重复（保存时服务端仍会检查）' }));
      } else {
        setErrors(prev => { const n = { ...prev }; delete n.companyCode; return n; });
      }
    } catch {
      if (seq !== codeCheckSeq.current) return;
      setErrors(prev => ({ ...prev, companyCode: '暂无法校验编码是否重复（保存时服务端仍会检查）' }));
    }
  };

  const handleUploadReady = (newFiles: UploadedFile[]) => {
    const newUrls = newFiles.map((f) => f.fileUrl || f.url).filter((u): u is string => Boolean(u));
    // 同步写镜像：`handleSubmit` 在 `await uploadFiles()` 之后立刻读它（那时 state 可能还没重渲染）。
    uploadedImageUrlsRef.current = [...uploadedImageUrlsRef.current, ...newUrls];
    setUploadedImageUrls(uploadedImageUrlsRef.current);
    setUploadedFiles(prev => [...prev, ...newFiles]);
  };

  const removeImage = async (index: number) => {
    const targetUrl = uploadedImageUrls[index];
    // 越界（例如列表已在别处变短）时无事可做——旧写法会拿 `undefined` 去 `includes`/`filter`，
    // 把最后一项也一并误删（`(f.fileUrl || f.url) !== undefined` 对每个元素都为真）。
    if (targetUrl === undefined) return;
    if (!existingImages.includes(targetUrl)) {
      const file = uploadedFiles.find((f) => (f.fileUrl || f.url) === targetUrl);
      if (file?.id) {
        try {
          await apiClient.deleteFile(file.id);
        } catch (err) {
          // 与 FileUpload 同一口径：服务端删除失败时**保留**这张图并说明原因。
          // 否则界面已经"删掉"，服务端文件仍被产品引用，用户却再也点不到删除入口。
          const reason = err instanceof Error && err.message ? `：${err.message}` : '，请稍后重试';
          setErrors(prev => ({ ...prev, image: `删除图片失败${reason}` }));
          return;
        }
      }
    }
    setUploadedImageUrls(prev => prev.filter((_, i) => i !== index));
    setUploadedFiles(prev => prev.filter((f) => (f.fileUrl || f.url) !== targetUrl));
    // KV-29：父级删图后同步 FileUpload 的本地条目，避免它留下一个打不开的成功图块。
    fileUploadRef.current?.dropFile(targetUrl);
  };

  /** KV-29：在 FileUpload 图块上删除成功后，父级图库与提交用的 ref 必须同步移除。 */
  const handleUploadRemove = (file: UploadedFile) => {
    const url = file.fileUrl || file.url;
    if (!url) return;
    uploadedImageUrlsRef.current = uploadedImageUrlsRef.current.filter((u) => u !== url);
    setUploadedImageUrls(uploadedImageUrlsRef.current);
    setUploadedFiles(prev => prev.filter((f) => (f.fileUrl || f.url) !== url));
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
    // 超长按原文拦住，不截短。空编码仍走必填；已经超长时不再盖成「请输入」。
    Object.assign(errs, validateScalarLengths(formData));
    if (!errs.companyCode && !formData.companyCode.trim()) errs.companyCode = '请输入产品编码';
    if (!formData.installationMethod.trim()) errs.installationMethod = '请选择安装方式';
    if (!formData.material.trim()) errs.material = '请选择材质';
    // 系列只在新建时必填。编辑无系列产品时 0 是合法的「未选择」，提交页会省略该键。
    if (isCreate && !formData.seriesId) errs.seriesId = '请选择产品系列';
    // 多语言主字段校验（产品创建要求 zh + en 名称都非空）。错误键为 `${lang}.${field}`，
    // 与 TranslationsPanel 读取的键一致，可直接共用同一个 errors 对象。
    Object.assign(errs, validateTranslations(formData.translations));
    // T05：变体非空行的规格必填 + 整表最多一个默认变体（错误键 `variants.<i>.sizeText`）。
    Object.assign(errs, validateVariants(formData.variants ?? []));
    // 后端 create/update 对产品级 installationMethod 和变体 installMethodCode 用同一条字典校验，
    // 未知值直接 404。历史脏值（字典项被删/改 code）不能原样再提交，也不能让受控 select
    // 因为"没有对应 option"而显示空白（看起来像没选）。这里在字典**成功加载**后两处一起拦；
    // 加载失败时不拦——否则一次字典故障会让所有历史值都变错误，连改个名字都保存不了
    // （页面顶部的加载失败横幅已经说明"不要把已选好的值改掉"）。
    if (optionsReady) {
      Object.assign(
        errs,
        validateInstallMethodCodes(
          formData.installationMethod,
          formData.variants ?? [],
          installOptions.map(o => o.code),
        ),
      );
    }
    setErrors(errs);
    const order: ProductFormTab[] = ['basic', 'images', 'specs', 'i18n'];
    const bad = order.find(name => Object.keys(errs).some(key => tabOfError(key) === name));
    if (bad) setTab(bad);
    // maxLength 拦不住已入库的超长备注，也不能拦住绕过属性的写入。超限只留在字段上，不打接口。
    if ((formData.remark ?? '').length > REMARK_MAX) {
      setTab('basic');
      return false;
    }
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault(); if (!validate()) return;
    // KV-31：上传阶段父级的 isSubmitting 还没置真，按钮仍可点 —— 这里必须自己加一道闸，
    // 否则第二次点击会把同一批文件重复上传（或拿上一次的 uploading 快照误报失败）。
    if (submittingRef.current || isSubmitting) return;
    submittingRef.current = true;
    setUploading(true);
    try {
      // T05：新维度先归一（丢空变体行、去重 code、重排 sortOrder）再交给页面拼 payload。
      // 归一放在组件里而不是各页面：两个页面共用本组件，放这里就不会"改一边忘一边"。
      const cleaned: ProductFormData = { ...formData, ...normalizeDimensions(formData) };
      // 先把待上传文件传完。`FileUpload` 每成功一个就回调 `handleUploadReady`，那里已把地址
      // **同步**追加进 `uploadedImageUrlsRef`；所以这里只读镜像，**不能再按 `pending` 追加一遍**
      // ——旧写法会重复追加同一文件（回调一次 + 这里一次），保存后产品图出现重复项。
      if (fileUploadRef.current) {
        const { failed } = await fileUploadRef.current.uploadFiles();
        // 有失败/遗留的失败条目就**阻断提交**：否则页面会跳走并提示"保存成功"，
        // 而产品实际缺图（用户只能回列表再找回来重传）。
        if (failed.length > 0) {
          const first = failed[0];
          throw new Error(
            `还有 ${failed.length} 个文件上传失败${first?.fileName ? `（${first.fileName}）` : ''}，请重试或删除该文件后再保存`
          );
        }
      }
      const finalUrls = [...uploadedImageUrlsRef.current];
      await onSubmit(cleaned, finalUrls);
    } catch (err) { setErrors(prev => ({ ...prev, general: err instanceof Error ? err.message : '操作失败' })); }
    finally { submittingRef.current = false; setUploading(false); }
  };

  const invalid = (field: string) => (errors[field] ? true : undefined);
  const errorTabs = new Set(Object.keys(errors).map(tabOfError).filter((item): item is ProductFormTab => item != null));
  const remarkTooLong = (formData.remark ?? '').length > REMARK_MAX;

  /** 变体行内的输入框：底色比行底色更浅一层，避免"输入框和行糊在一起"。 */
  const variantInvalid = (field: string) => (errors[field] ? true : undefined);

  return (
    <div className="admin-paper">
      {errors.general && <div className="mx-5 mt-5 flex items-center gap-2 rounded-2xl p-4 text-sm" style={adminErrorStyle}><QuestionMarkCircle size={16} className="flex-shrink-0" />{errors.general}</div>}

      {/* 字典加载失败必须说出来：一个空下拉框与"这个字典本来就没有数据"看起来**完全一样**，
          运营只会以为该维度没选项，然后把产品存成缺维度。等 6 个请求都有结论后再提示，
          避免加载中途闪一下。 */}
      {!loadingOptions && optionsError !== '' && (
        <div role="alert" className="mx-5 mt-5 flex items-center gap-2 rounded-2xl p-4 text-sm" style={adminErrorStyle}>
          <QuestionMarkCircle size={16} className="flex-shrink-0" />
          <span>{optionsError}下拉选项加载失败，对应字段暂时没有可选项。刷新页面可重试；<b>不要</b>把已选好的值改掉。</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="admin-form">
        <div className="admin-form-tabs admin-form-span" role="tablist" aria-label="产品表单分节">
          {(Object.keys(TAB_LABEL) as ProductFormTab[]).map(key => (
            <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}>
              {TAB_LABEL[key]}
              {errorTabs.has(key) ? <i className="admin-err-dot" aria-label="有未通过的校验" /> : null}
            </button>
          ))}
        </div>
        {/* 图库。拖拽排序与主图逻辑不变。 */}
        <div className="admin-form-side" hidden={tab !== 'images'}>
          <h3 className="admin-section-title">图片</h3><label className="text-sm font-medium mb-2 block" style={adminTextSecondary}>图库 <span className="font-normal" style={adminTextMuted}>(拖拽排序，第一张为主图。JPG / PNG / WEBP)</span></label>
          {/* 张数写死在 maxFiles。system_settings.product_max_images 不读取，后台该项只读。 */}
          <FileUpload ref={fileUploadRef} businessType="products" businessId={`temp_${Date.now()}`} accept=".jpg,.jpeg,.png,.gif,.webp" maxSize={10 * 1024 * 1024} maxFiles={10} autoUpload={false} onUploadSuccess={handleUploadReady} onUploadRemove={handleUploadRemove} onUploadError={(msg) => setErrors(prev => ({ ...prev, image: msg }))} />
          {errors.image && <p className="mt-1 text-sm" style={adminDangerText}>{errors.image}</p>}
          {uploadedImageUrls.length > 0 && (
            <div className="mt-4">
              <div className="flex flex-wrap gap-3">
                {uploadedImageUrls.map((url, i) => (
                  <div key={`${url}-${i}`} className="relative group"
                    draggable onDragStart={e => e.dataTransfer.setData('text/plain', String(i))}
                    onDragOver={e => e.preventDefault()}
                    onDrop={e => { e.preventDefault(); const from = parseInt(e.dataTransfer.getData('text/plain')); if (from !== i) moveImage(from, i); }}>
                    <div className="h-24 w-24 overflow-hidden rounded-2xl"
                      style={{ border: '1px solid var(--admin-border)', boxShadow: i === 0 ? '0 0 0 2px var(--accent)' : undefined }}>
                      <img src={url} alt={`图片 ${i + 1}`} className="w-full h-full object-cover cursor-grab active:cursor-grabbing" loading="lazy" />
                    </div>
                    {/* 居中徽章：这里**刻意**用物理 left-1/2 而不是 start-1/2。
                        `left-1/2` + `-translate-x-1/2` 是物理居中，LTR/RTL 下都居中；
                        换成 start-1/2 后 RTL 会变成 right:50% 再向左平移自身宽度，
                        结果偏掉半个元素宽——方向类全量清扫时别把它一起改了。 */}
                    {i === 0 && <div className="absolute -top-1.5 left-1/2 z-10 -translate-x-1/2 rounded-full px-2 py-0.5 text-[10px] font-semibold text-white" style={{ background: 'var(--accent)' }}>主图</div>}
                    <div className="absolute inset-0 flex items-center justify-center gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 rounded-2xl" style={{ background: 'rgba(0,0,0,0.5)' }}>
                      {i > 0 && <button type="button" aria-label={`将第 ${i + 1} 张图片设为主图`} title={`将第 ${i + 1} 张图片设为主图`} onClick={(e) => { e.stopPropagation(); setPrimary(i); }} className="px-1.5 py-0.5 text-[10px] font-medium rounded-2xl cursor-pointer" style={{ background: 'var(--accent)', color: '#fff' }}>主图</button>}
                      <button type="button" aria-label={`删除第 ${i + 1} 张图片`} title={`删除第 ${i + 1} 张图片`} onClick={(e) => { e.stopPropagation(); removeImage(i); }} className="px-1.5 py-0.5 text-[10px] font-medium rounded-2xl cursor-pointer" style={{ background: 'var(--danger)', color: '#fff' }}>删除</button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* 左侧主字段。名称在下方的译文面板里（10 语言），不在这里再做一份扁平输入。 */}
        <div className="admin-form-main grid grid-cols-1 gap-4" hidden={tab !== 'basic'}>
          <h3 className="admin-section-title">基本信息</h3>
          <div>
            <label htmlFor="product-company-code" className="text-sm font-medium mb-2 block" style={adminTextSecondary}>产品编码 <span style={adminDangerText}>*</span></label>
            <input id="product-company-code" type="text" name="companyCode" value={formData.companyCode} onChange={handleChange} maxLength={PRODUCT_SCALAR_LIMITS.companyCode} className="admin-input text-sm" aria-invalid={invalid('companyCode')} placeholder="请输入产品编码" disabled={isSubmitting} onBlur={handleCompanyCodeBlur} />
            {errors.companyCode && <p className="mt-1 text-sm" style={adminDangerText}>{errors.companyCode}</p>}
          </div>
          <div>
            <label htmlFor="product-sht-model" className="text-sm font-medium mb-2 block" style={adminTextSecondary}>尚宏堂型号</label>
            <input id="product-sht-model" type="text" name="shtModel" value={formData.shtModel ?? ''} onChange={handleChange} maxLength={PRODUCT_SCALAR_LIMITS.shtModel} className="admin-input text-sm" aria-invalid={invalid('shtModel')} placeholder="供应商型号（可空，如 Q-139）" disabled={isSubmitting} />
            {errors.shtModel && <p className="mt-1 text-sm" style={adminDangerText}>{errors.shtModel}</p>}
          </div>
          <div>
            <label htmlFor="product-installation-method" className="text-sm font-medium mb-2 block" style={adminTextSecondary}>安装方式 <span style={adminDangerText}>*</span></label>
            <select id="product-installation-method" name="installationMethod" value={formData.installationMethod} onChange={handleChange} className="admin-input text-sm" aria-invalid={invalid('installationMethod')} disabled={isSubmitting}>
              <option value="" style={adminOptionStyle}>请选择安装方式</option>
              {/* 与变体下拉同一口径：value 不在 option 里时受控 select 会显示空白，
                  看起来像没选，但 state 里还带着旧 code。保留这一项并标明来源。 */}
              {formData.installationMethod && !installOptions.some(o => o.code === formData.installationMethod) && (
                <option value={formData.installationMethod} style={adminOptionStyle}>
                  {formData.installationMethod}{optionsReady ? '（已失效，请重新选择）' : '（选项未加载）'}
                </option>
              )}
              {installOptions.map(o => <option key={o.code} value={o.code} style={adminOptionStyle}>{o.name} ({o.code})</option>)}
            </select>
            {errors.installationMethod && <p className="mt-1 text-sm" style={adminDangerText}>{errors.installationMethod}</p>}
          </div>
          <div>
            <label htmlFor="product-material" className="text-sm font-medium mb-2 block" style={adminTextSecondary}>材质 <span style={adminDangerText}>*</span></label>
            <select id="product-material" name="material" value={formData.material} onChange={handleChange} className="admin-input text-sm" aria-invalid={invalid('material')} disabled={isSubmitting}>
              <option value="" style={adminOptionStyle}>请选择材质</option>
              {materialOptions.map(o => <option key={o.code} value={o.code} style={adminOptionStyle}>{o.name} ({o.code})</option>)}
            </select>
            <p className="mt-1 text-xs" style={adminTextSecondary}>公开筛选的主材质。选定后会计入下方多选；只选这里、不点芯片也会写入公开筛选。</p>
            {errors.material && <p className="mt-1 text-sm" style={adminDangerText}>{errors.material}</p>}
          </div>
          <div>
            <label htmlFor="product-series" className="text-sm font-medium mb-2 block" style={adminTextSecondary}>产品系列{isCreate && <> <span style={adminDangerText}>*</span></>}</label>
            {/* 0 与空字符串都是「未选择」。直接把 0 绑到 value 上对不上 value="" 的占位项，下拉会看起来像选中了某一条。 */}
            <select id="product-series" name="seriesId" value={formData.seriesId || ''} onChange={handleChange} className="admin-input text-sm" aria-invalid={invalid('seriesId')} disabled={isSubmitting}>
              <option value="" style={adminOptionStyle}>请选择产品系列</option>
              {seriesOptions.map(o => <option key={o.id} value={o.id} style={adminOptionStyle}>{o.name}</option>)}
            </select>
            {errors.seriesId && <p className="mt-1 text-sm" style={adminDangerText}>{errors.seriesId}</p>}
          </div>
          <div>
            <label htmlFor="product-category" className="text-sm font-medium mb-2 block" style={adminTextSecondary}>产品类目</label>
            <select id="product-category" name="categoryId" value={formData.categoryId ?? NO_TAXONOMY_ID} onChange={handleChange} className="admin-input text-sm" aria-invalid={invalid('categoryId')} disabled={isSubmitting}>
              <option value={NO_TAXONOMY_ID} style={adminOptionStyle}>未选择</option>
              {categoryOptions.map(o => <option key={o.id} value={o.id} style={adminOptionStyle}>{o.label}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="product-style" className="text-sm font-medium mb-2 block" style={adminTextSecondary}>风格系列</label>
            <select id="product-style" name="styleId" value={formData.styleId ?? NO_TAXONOMY_ID} onChange={handleChange} className="admin-input text-sm" aria-invalid={invalid('styleId')} disabled={isSubmitting}>
              <option value={NO_TAXONOMY_ID} style={adminOptionStyle}>未选择</option>
              {styleOptions.map(o => <option key={o.id} value={o.id} style={adminOptionStyle}>{o.label}</option>)}
            </select>
            {/* 「风格系列」与上面的「产品系列」是两个正交维度：后者是拉手**结构**系列，
                前者是营销**风格**系列。名字像，含义完全不同，别合并。 */}
            <p className="mt-1 text-xs" style={adminTextSecondary}>营销风格维度，与上面的「产品系列」（结构系列）互相独立</p>
          </div>
          <div>
            <label htmlFor="product-subtype" className="text-sm font-medium mb-2 block" style={adminTextSecondary}>子类型</label>
            <input id="product-subtype" type="text" name="subtype" value={formData.subtype} onChange={handleChange} maxLength={PRODUCT_SCALAR_LIMITS.subtype} className="admin-input text-sm" aria-invalid={invalid('subtype')} placeholder="请输入子类型" disabled={isSubmitting} />
            {errors.subtype && <p className="mt-1 text-sm" style={adminDangerText}>{errors.subtype}</p>}
          </div>
          <fieldset className="min-w-0">
            <legend className="mb-2 block text-sm font-medium" style={adminTextSecondary}>状态</legend>
            <div className="admin-radios">
              {(['正常', '测试中', '停产'] as const).map(value => (
                <label key={value} className="inline-flex items-center gap-2 text-sm" style={adminTextSecondary}>
                  <input type="radio" name="status" value={value} checked={formData.status === value} onChange={handleChange} disabled={isSubmitting} />
                  {value}
                </label>
              ))}
              {formData.status && !(['正常', '测试中', '停产'] as readonly string[]).includes(formData.status) && (
                <label className="inline-flex items-center gap-2 text-sm" style={adminTextSecondary}>
                  <input type="radio" name="status" value={formData.status} checked onChange={handleChange} disabled={isSubmitting} />
                  {formData.status}
                </label>
              )}
            </div>
          </fieldset>
        </div>

        {/* 材质 / 表面处理：SPU 级多对多。公开筛选只认 materialCodes → product_materials。
            上方带星下拉是主材质，改它会并进这里（空多选时至少有这一条）。
            遗留列 products.material 仍写空串，不参与筛选，也不要靠删列。 */}
        <div className="admin-form-span grid grid-cols-1 gap-6 md:grid-cols-2" hidden={tab !== 'specs'}>
          <div>
            <label className="text-sm font-medium mb-2 block" style={adminTextSecondary}>材质（多选）</label>
            <p className="mb-2 text-xs" style={adminTextSecondary}>可追加其它材质。公开列表和 ?material= 认这里的全部 code，含上方主材质。</p>
            <div className="flex flex-wrap gap-2" role="group" aria-label="材质（多选）">
              {materialOptions.length === 0
                ? <span className="text-xs" style={adminTextMuted}>暂无可选材质，请先在字典管理中添加</span>
                : materialOptions.map(o => {
                  const active = (formData.materialCodes ?? []).includes(o.code);
                  return (
                    <button key={o.code} type="button" aria-pressed={active} disabled={isSubmitting} onClick={() => toggleCode('materialCodes', o.code)}
                      className="px-3 py-1.5 text-xs font-medium rounded-2xl transition-colors cursor-pointer disabled:cursor-not-allowed"
                      style={active ? { background: 'var(--accent-soft)', color: 'var(--accent-deep)' } : { background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>
                      {o.name} ({o.code})
                    </button>
                  );
                })}
            </div>
          </div>
          <div>
            <label className="text-sm font-medium mb-2 block" style={adminTextSecondary}>表面处理（多选）</label>
            <div className="flex flex-wrap gap-2" role="group" aria-label="表面处理（多选）">
              {finishOptions.length === 0
                ? <span className="text-xs" style={adminTextMuted}>暂无可选表面处理，请先在字典管理中添加</span>
                : finishOptions.map(o => {
                  const active = (formData.finishCodes ?? []).includes(o.code);
                  return (
                    <button key={o.code} type="button" aria-pressed={active} disabled={isSubmitting} onClick={() => toggleCode('finishCodes', o.code)}
                      className="px-3 py-1.5 text-xs font-medium rounded-2xl transition-colors cursor-pointer disabled:cursor-not-allowed"
                      style={active ? { background: 'var(--accent-soft)', color: 'var(--accent-deep)' } : { background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>
                      {o.label} ({o.code})
                    </button>
                  );
                })}
            </div>
          </div>
        </div>

        {/* 规格变体（SKU）：维度 = 规格/尺寸 × 安装方式。材质与表面处理**不下沉**到 SKU
            （源数据没有"哪些规格×颜色是有效组合"的信息，强行展开等于造数据）。 */}
        <div className="admin-form-span" hidden={tab !== 'specs'}>
          <h3 className="admin-section-title">规格</h3>
          <div className="flex items-center justify-between mb-2">
            <label className="text-sm font-medium" style={adminTextSecondary}>规格变体（SKU）</label>
            <button type="button" onClick={addVariantRow} disabled={isSubmitting}
              className="px-3 py-1.5 text-xs font-medium rounded-2xl transition-colors cursor-pointer disabled:cursor-not-allowed"
              style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>+ 添加规格</button>
          </div>
          <p className="text-xs mb-3" style={adminTextSecondary}>
            每行一个规格。默认变体是详情页默认选中的那个（整表最多一个，都不勾则第一行兜底）。
            全部留空 = 不创建变体；一旦创建，至少要有 1 行。
          </p>
          {errors['variants.default'] && <p className="mb-2 text-sm" style={adminDangerText}>{errors['variants.default']}</p>}
          {(formData.variants ?? []).length === 0
            ? <p className="text-sm" style={adminTextMuted}>暂无规格变体</p>
            : (
              <div className="space-y-3">
                {(formData.variants ?? []).map((row, index) => (
                  <div key={index} className="p-3 rounded-2xl" style={{ background: 'var(--admin-bg-hover)', border: '1px solid var(--admin-border)' }}>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                      <div className="col-span-2 md:col-span-1">
                        <label htmlFor={`product-variant-${index}-code`} className="text-xs block mb-1" style={adminTextMuted}>变体编码</label>
                        <input id={`product-variant-${index}-code`} type="text" value={row.variantCode ?? ''} onChange={e => updateVariantRow(index, { variantCode: e.target.value })}
                          maxLength={PRODUCT_SCALAR_LIMITS.variantCode}
                          className="admin-input is-inset text-sm" aria-invalid={variantInvalid(`variants.${index}.variantCode`)}
                          placeholder="如 SKU-1" disabled={isSubmitting} />
                        {errors[`variants.${index}.variantCode`] && <p className="mt-1 text-xs" style={adminDangerText}>{errors[`variants.${index}.variantCode`]}</p>}
                      </div>
                      <div className="col-span-2 md:col-span-1">
                        <label htmlFor={`product-variant-${index}-spec`} className="text-xs block mb-1" style={adminTextMuted}>规格 <span style={adminDangerText}>*</span></label>
                        <input id={`product-variant-${index}-spec`} type="text" value={row.sizeText ?? ''} onChange={e => updateVariantRow(index, { sizeText: e.target.value })}
                          maxLength={PRODUCT_SCALAR_LIMITS.sizeText}
                          className="admin-input is-inset text-sm" aria-invalid={variantInvalid(`variants.${index}.sizeText`)}
                          placeholder="如 2.4M" disabled={isSubmitting} />
                        {errors[`variants.${index}.sizeText`] && <p className="mt-1 text-xs" style={adminDangerText}>{errors[`variants.${index}.sizeText`]}</p>}
                      </div>
                      {([['lengthMm', '长(mm)', 'length'], ['widthMm', '宽(mm)', 'width'], ['heightMm', '高(mm)', 'height'], ['thicknessMm', '厚(mm)', 'thickness']] as const).map(([field, label, slug]) => (
                        <div key={field}>
                          <label htmlFor={`product-variant-${index}-${slug}`} className="text-xs block mb-1" style={adminTextMuted}>{label}</label>
                          {/* min 挡不住粘贴。这里只标 decimal(10,2) 的上界，不把负数或超范围收成合法值。 */}
                          <input id={`product-variant-${index}-${slug}`} type="number" min={0} max="99999999.99" value={row[field] ?? ''} onChange={e => updateVariantRow(index, { [field]: toDimensionNumber(e.target.value) })}
                            className="admin-input is-inset text-sm" aria-invalid={variantInvalid(`variants.${index}.${field}`)}
                            placeholder="可空" disabled={isSubmitting} />
                        </div>
                      ))}
                      <div className="col-span-2">
                        <label htmlFor={`product-variant-${index}-install`} className="text-xs block mb-1" style={adminTextMuted}>安装方式</label>
                        <select id={`product-variant-${index}-install`} value={row.installMethodCode ?? ''} onChange={e => updateVariantRow(index, { installMethodCode: e.target.value })}
                          className="admin-input is-inset text-sm" aria-invalid={variantInvalid(`variants.${index}.installMethodCode`)} disabled={isSubmitting}>
                          <option value="" style={adminOptionStyle}>沿用产品安装方式</option>
                          {/* 脏值兜底：受控 select 的 value 不在 option 列表里时会显示空白，
                              看起来像"没选"，但 state 里其实还带着旧 code（提交会 400）。
                              保留这一项并标注来源，用户能看到"这里有个值但已失效"而不是被静默抹掉。 */}
                          {row.installMethodCode && !installOptions.some(o => o.code === row.installMethodCode) && (
                            <option value={row.installMethodCode} style={adminOptionStyle}>
                              {row.installMethodCode}{optionsReady ? '（已失效，请重新选择）' : '（选项未加载）'}
                            </option>
                          )}
                          {installOptions.map(o => <option key={o.code} value={o.code} style={adminOptionStyle}>{o.name} ({o.code})</option>)}
                        </select>
                        {errors[`variants.${index}.installMethodCode`] && <p className="mt-1 text-xs" style={adminDangerText}>{errors[`variants.${index}.installMethodCode`]}</p>}
                      </div>
                    </div>
                    <div className="flex items-center gap-4 mt-3">
                      <label className="inline-flex items-center gap-2 text-xs cursor-pointer" style={adminTextSecondary}>
                        <input type="radio" name="variantDefault" checked={row.isDefault === true} onChange={() => setDefaultVariant(index)} disabled={isSubmitting} className="cursor-pointer" />
                        默认变体
                      </label>
                      <button type="button" onClick={() => removeVariantRow(index)} disabled={isSubmitting}
                        className="ms-auto cursor-pointer rounded-2xl px-2.5 py-1 text-xs text-[var(--admin-text-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]">删除该规格</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
        </div>

        {/* 多语言内容（10 语言）：名称 + 描述。取代旧的固定中/英双语输入。 */}
        <div className="admin-form-span" hidden={tab !== 'i18n'}>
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
        </div>
        <div className="admin-form-span" hidden={tab !== 'basic'}>
          <label htmlFor="product-remark" className="text-sm font-medium mb-2 block" style={adminTextSecondary}>备注</label>
          <textarea id="product-remark" name="remark" value={formData.remark || ''} onChange={handleChange} rows={4} maxLength={REMARK_MAX} aria-invalid={remarkTooLong || undefined} aria-describedby={remarkTooLong ? 'product-remark-hint product-remark-error' : 'product-remark-hint'} className="admin-input resize-none text-sm" placeholder="请输入备注信息" disabled={isSubmitting} />
          <p id="product-remark-hint" className="mt-1 text-xs" style={adminTextMuted}>最多 {REMARK_MAX} 字</p>
          {remarkTooLong && <p id="product-remark-error" role="alert" className="mt-1 text-xs" style={adminDangerText}>备注长度不能超过 {REMARK_MAX} 字</p>}
        </div>
        <div className="admin-form-bar admin-form-span">
          <button type="button" onClick={requestClose} className="admin-btn-ghost cursor-pointer text-sm">取消</button>
          <button type="submit" disabled={isSubmitting || uploading} className="admin-btn-primary cursor-pointer text-sm">{isSubmitting || uploading ? '提交中...' : submitLabel}</button>
        </div>
      </form>
      {askDiscard && (
        <div className="admin-cmd-root" style={{ zIndex: 80 }} role="presentation">
          <div className="admin-paper mx-4 w-full max-w-sm p-5" role="alertdialog" aria-labelledby="product-discard-title" aria-describedby="product-discard-desc">
            <h2 id="product-discard-title" className="mb-2 text-base font-semibold">放弃未保存的更改？</h2>
            <p id="product-discard-desc" className="mb-4 text-sm" style={{ color: 'var(--slate)' }}>关闭后面板中的修改会丢失。</p>
            <div className="flex justify-end gap-2">
              <button type="button" className="admin-btn-ghost cursor-pointer text-sm" onClick={() => setAskDiscard(false)}>继续编辑</button>
              <button type="button" className="admin-btn-primary cursor-pointer text-sm" onClick={() => { setAskDiscard(false); if (onCancel) onCancel(); else window.history.back(); }}>放弃</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
});

export default ProductForm;
