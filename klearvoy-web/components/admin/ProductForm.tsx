'use client';

import { useState, useEffect, useRef } from 'react';
import FileUpload, { FileUploadRef } from '@/components/FileUpload';
import { apiClient } from '@/lib/api';
import { adminText, adminTextSecondary, adminTextMuted } from '@/lib/admin-theme';

export interface ProductFormData {
  companyCode: string;
  nameCn: string;
  nameEn: string;
  installationMethod: string;
  material: string;
  seriesId: number;
  subtype: string;
  status: string;
  creator?: string;
  remark?: string;
}

interface DdOption {
  id: number;
  name: string;
}

interface DictOption {
  code: string;
  name: string;
}

interface Props {
  /** Initial data for edit mode; omit for create mode */
  initialData?: ProductFormData;
  /** Existing image URLs to show (edit mode) */
  existingImages?: string[];
  /** Called when form is submitted and validated */
  onSubmit: (data: ProductFormData, uploadedUrls: string[]) => Promise<void>;
  /** Whether form is currently submitting */
  isSubmitting?: boolean;
  /** Mode label */
  submitLabel?: string;
}

export default function ProductForm({
  initialData,
  existingImages = [],
  onSubmit,
  isSubmitting = false,
  submitLabel = '保存',
}: Props) {
  const fileUploadRef = useRef<FileUploadRef>(null);

  const [formData, setFormData] = useState<ProductFormData>(initialData || {
    companyCode: '',
    nameCn: '',
    nameEn: '',
    installationMethod: '',
    material: '',
    seriesId: 1,
    subtype: '',
    status: '正常',
    remark: '',
  });

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [uploadedImageUrls, setUploadedImageUrls] = useState<string[]>(existingImages);
  const [uploadedFiles, setUploadedFiles] = useState<any[]>([]);
  const [seriesOptions, setSeriesOptions] = useState<DdOption[]>([]);
  const [materialOptions, setMaterialOptions] = useState<DictOption[]>([]);
  const [installOptions, setInstallOptions] = useState<DictOption[]>([]);

  // Sync initialData / existingImages when they change (edit mode)
  useEffect(() => {
    if (initialData) setFormData(initialData);
  }, [initialData]);

  useEffect(() => {
    setUploadedImageUrls(existingImages);
  }, [existingImages]);

  // Load dropdown options
  useEffect(() => {
    apiClient.getSeries().then(res => {
      if (res.success && res.data) {
        const list = res.data as DdOption[];
        setSeriesOptions(list);
        if (list.length > 0 && !initialData?.seriesId) {
          setFormData(prev => ({ ...prev, seriesId: list[0].id }));
        }
      }
    }).catch(() => {});
    apiClient.getMaterials().then(res => {
      if (res.success && res.data) setMaterialOptions(res.data as DictOption[]);
    }).catch(() => {});
    apiClient.getInstallationMethods().then(res => {
      if (res.success && res.data) setInstallOptions(res.data as DictOption[]);
    }).catch(() => {});
  }, []);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: name === 'seriesId' ? (value ? parseInt(value) : 1) : value,
    }));
    if (errors[name]) setErrors(prev => { const n = { ...prev }; delete n[name]; return n; });
  };

  const handleCompanyCodeBlur = async () => {
    const code = formData.companyCode.trim();
    if (!code || (initialData && code === initialData.companyCode)) return;
    try {
      const res = await apiClient.checkCompanyCodeExists(code);
      if (res.success && res.data) setErrors(prev => ({ ...prev, companyCode: '该产品编码已存在' }));
      else setErrors(prev => { const n = { ...prev }; delete n.companyCode; return n; });
    } catch { /* non-blocking */ }
  };

  const handleUploadReady = (newFiles: any[]) => {
    const newUrls = newFiles.map((f: any) => f.fileUrl || f.url).filter(Boolean);
    setUploadedImageUrls(prev => [...prev, ...newUrls]);
    setUploadedFiles(prev => [...prev, ...newFiles]);
  };

  const removeImage = async (index: number) => {
    const targetUrl = uploadedImageUrls[index];
    // If it's a pre-existing image (in existingImages) we don't delete via API
    if (!existingImages.includes(targetUrl)) {
      const file = uploadedFiles.find((f: any) => (f.fileUrl || f.url) === targetUrl);
      if (file?.id) {
        try { await apiClient.deleteFile(file.id); } catch {}
      }
    }
    setUploadedImageUrls(prev => prev.filter((_, i) => i !== index));
    setUploadedFiles(prev => prev.filter((f: any) => (f.fileUrl || f.url) !== targetUrl));
  };

  const validate = (): boolean => {
    const errs: Record<string, string> = {};
    if (!formData.companyCode.trim()) errs.companyCode = '请输入产品编码';
    if (!formData.nameCn.trim()) errs.nameCn = '请输入中文名称';
    if (!formData.nameEn.trim()) errs.nameEn = '请输入英文名称';
    if (!formData.installationMethod.trim()) errs.installationMethod = '请选择安装方式';
    if (!formData.material.trim()) errs.material = '请选择材质';
    if (!formData.seriesId) errs.seriesId = '请选择产品系列';
    if (!formData.subtype.trim()) errs.subtype = '请输入子类型';
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;
    try {
      let finalUrls = [...uploadedImageUrls];
      // Upload any pending files
      if (fileUploadRef.current) {
        const pending = await fileUploadRef.current.uploadFiles();
        if (pending.length > 0) {
          const pendingUrls = pending.map((f: any) => f.fileUrl || f.url).filter(Boolean);
          finalUrls = [...finalUrls, ...pendingUrls];
          setUploadedImageUrls(finalUrls);
          setUploadedFiles(prev => [...prev, ...pending]);
        }
      }
      await onSubmit(formData, finalUrls);
    } catch (err: any) {
      setErrors(prev => ({ ...prev, general: err.message || '操作失败' }));
    }
  };

  const inputStyle = (field: string): React.CSSProperties => ({
    background: 'var(--admin-bg-hover)',
    border: `1px solid ${errors[field] ? 'rgba(239,68,68,0.4)' : 'var(--admin-border)'}`,
    color: 'var(--admin-text)',
  });

  return (
    <div className="admin-card p-6">
      {errors.general && (
        <div className="p-4 rounded-xl text-sm flex items-center gap-2 mb-6"
          style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.2)', color: '#fca5a5' }}>
          <svg className="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          {errors.general}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Image Upload */}
        <div>
          <label className="text-sm font-medium mb-2 block" style={adminTextSecondary}>产品图片</label>
          <FileUpload
            ref={fileUploadRef}
            businessType="products"
            businessId={`temp_${Date.now()}`}
            accept="image/*"
            maxSize={10 * 1024 * 1024}
            maxFiles={5}
            autoUpload={false}
            onUploadSuccess={handleUploadReady}
            onUploadError={(msg) => setErrors(prev => ({ ...prev, image: msg }))}
          />
          {errors.image && <p className="mt-1 text-sm" style={{ color: '#fca5a5' }}>{errors.image}</p>}
          {uploadedImageUrls.length > 0 && (
            <div className="mt-4">
              <p className="text-sm mb-2" style={adminTextSecondary}>已上传 {uploadedImageUrls.length} 张图片：</p>
              <div className="flex flex-wrap gap-3">
                {uploadedImageUrls.map((url, i) => (
                  <div key={i} className="relative group">
                    <img src={url} alt={`预览 ${i + 1}`} className="w-24 h-24 object-cover rounded-lg"
                      style={{ border: '1px solid var(--admin-border)' }} loading="lazy" />
                    <button type="button" onClick={() => removeImage(i)}
                      className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full flex items-center justify-center cursor-pointer opacity-0 group-hover:opacity-100 transition-opacity"
                      style={{ background: 'rgba(239,68,68,0.9)', color: '#fff' }} title="移除">
                      <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    </button>
                  </div>
                ))}
              </div>
              <p className="text-sm mt-2" style={adminTextMuted}>点击上传区域可继续添加</p>
            </div>
          )}
        </div>

        {/* Form Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Company Code */}
          <div>
            <label className="text-sm font-medium mb-2 block" style={adminTextSecondary}>产品编码 <span style={{ color: '#f87171' }}>*</span></label>
            <input type="text" name="companyCode" value={formData.companyCode} onChange={handleChange}
              className="w-full px-4 py-3 rounded-lg text-sm focus:outline-none focus:ring-2 transition-all duration-300"
              style={inputStyle('companyCode')} placeholder="请输入产品编码" disabled={isSubmitting}
              onFocus={e => { e.currentTarget.style.borderColor = 'rgba(6,214,240,0.4)'; }}
              onBlur={e => {
                handleCompanyCodeBlur();
                e.currentTarget.style.borderColor = errors.companyCode ? 'rgba(239,68,68,0.4)' : 'var(--admin-border)';
              }}
            />
            {errors.companyCode && <p className="mt-1 text-sm" style={{ color: '#fca5a5' }}>{errors.companyCode}</p>}
          </div>

          {/* Name CN */}
          <div>
            <label className="text-sm font-medium mb-2 block" style={adminTextSecondary}>中文名称 <span style={{ color: '#f87171' }}>*</span></label>
            <input type="text" name="nameCn" value={formData.nameCn} onChange={handleChange}
              className="w-full px-4 py-3 rounded-lg text-sm focus:outline-none focus:ring-2 transition-all duration-300"
              style={inputStyle('nameCn')} placeholder="请输入中文名称" disabled={isSubmitting}
              onFocus={e => { e.currentTarget.style.borderColor = 'rgba(6,214,240,0.4)'; }}
              onBlur={e => { e.currentTarget.style.borderColor = errors.nameCn ? 'rgba(239,68,68,0.4)' : 'var(--admin-border)'; }}
            />
            {errors.nameCn && <p className="mt-1 text-sm" style={{ color: '#fca5a5' }}>{errors.nameCn}</p>}
          </div>

          {/* Name EN */}
          <div>
            <label className="text-sm font-medium mb-2 block" style={adminTextSecondary}>英文名称 <span style={{ color: '#f87171' }}>*</span></label>
            <input type="text" name="nameEn" value={formData.nameEn} onChange={handleChange}
              className="w-full px-4 py-3 rounded-lg text-sm focus:outline-none focus:ring-2 transition-all duration-300"
              style={inputStyle('nameEn')} placeholder="请输入英文名称" disabled={isSubmitting}
              onFocus={e => { e.currentTarget.style.borderColor = 'rgba(6,214,240,0.4)'; }}
              onBlur={e => { e.currentTarget.style.borderColor = errors.nameEn ? 'rgba(239,68,68,0.4)' : 'var(--admin-border)'; }}
            />
            {errors.nameEn && <p className="mt-1 text-sm" style={{ color: '#fca5a5' }}>{errors.nameEn}</p>}
          </div>

          {/* Installation Method */}
          <div>
            <label className="text-sm font-medium mb-2 block" style={adminTextSecondary}>安装方式 <span style={{ color: '#f87171' }}>*</span></label>
            <select name="installationMethod" value={formData.installationMethod} onChange={handleChange}
              className="w-full px-4 py-3 rounded-lg text-sm focus:outline-none focus:ring-2 transition-all duration-300"
              style={inputStyle('installationMethod')} disabled={isSubmitting}
              onFocus={e => { e.currentTarget.style.borderColor = 'rgba(6,214,240,0.4)'; }}
              onBlur={e => { e.currentTarget.style.borderColor = errors.installationMethod ? 'rgba(239,68,68,0.4)' : 'var(--admin-border)'; }}
            >
              <option value="" style={{ background: '#111118', color: '#f1f1f3' }}>请选择安装方式</option>
              {installOptions.map(opt => (
                <option key={opt.code} value={opt.code} style={{ background: '#111118', color: '#f1f1f3' }}>{opt.name} ({opt.code})</option>
              ))}
            </select>
            {errors.installationMethod && <p className="mt-1 text-sm" style={{ color: '#fca5a5' }}>{errors.installationMethod}</p>}
          </div>

          {/* Material */}
          <div>
            <label className="text-sm font-medium mb-2 block" style={adminTextSecondary}>材质 <span style={{ color: '#f87171' }}>*</span></label>
            <select name="material" value={formData.material} onChange={handleChange}
              className="w-full px-4 py-3 rounded-lg text-sm focus:outline-none focus:ring-2 transition-all duration-300"
              style={inputStyle('material')} disabled={isSubmitting}
              onFocus={e => { e.currentTarget.style.borderColor = 'rgba(6,214,240,0.4)'; }}
              onBlur={e => { e.currentTarget.style.borderColor = errors.material ? 'rgba(239,68,68,0.4)' : 'var(--admin-border)'; }}
            >
              <option value="" style={{ background: '#111118', color: '#f1f1f3' }}>请选择材质</option>
              {materialOptions.map(opt => (
                <option key={opt.code} value={opt.code} style={{ background: '#111118', color: '#f1f1f3' }}>{opt.name} ({opt.code})</option>
              ))}
            </select>
            {errors.material && <p className="mt-1 text-sm" style={{ color: '#fca5a5' }}>{errors.material}</p>}
          </div>

          {/* Series */}
          <div>
            <label className="text-sm font-medium mb-2 block" style={adminTextSecondary}>产品系列 <span style={{ color: '#f87171' }}>*</span></label>
            <select name="seriesId" value={formData.seriesId} onChange={handleChange}
              className="w-full px-4 py-3 rounded-lg text-sm focus:outline-none focus:ring-2 transition-all duration-300"
              style={inputStyle('seriesId')} disabled={isSubmitting}
              onFocus={e => { e.currentTarget.style.borderColor = 'rgba(6,214,240,0.4)'; }}
              onBlur={e => { e.currentTarget.style.borderColor = errors.seriesId ? 'rgba(239,68,68,0.4)' : 'var(--admin-border)'; }}
            >
              <option value="" style={{ background: '#111118', color: '#f1f1f3' }}>请选择产品系列</option>
              {seriesOptions.map(opt => (
                <option key={opt.id} value={opt.id} style={{ background: '#111118', color: '#f1f1f3' }}>{opt.name}</option>
              ))}
            </select>
            {errors.seriesId && <p className="mt-1 text-sm" style={{ color: '#fca5a5' }}>{errors.seriesId}</p>}
          </div>

          {/* Subtype */}
          <div>
            <label className="text-sm font-medium mb-2 block" style={adminTextSecondary}>子类型 <span style={{ color: '#f87171' }}>*</span></label>
            <input type="text" name="subtype" value={formData.subtype} onChange={handleChange}
              className="w-full px-4 py-3 rounded-lg text-sm focus:outline-none focus:ring-2 transition-all duration-300"
              style={inputStyle('subtype')} placeholder="请输入子类型" disabled={isSubmitting}
              onFocus={e => { e.currentTarget.style.borderColor = 'rgba(6,214,240,0.4)'; }}
              onBlur={e => { e.currentTarget.style.borderColor = errors.subtype ? 'rgba(239,68,68,0.4)' : 'var(--admin-border)'; }}
            />
            {errors.subtype && <p className="mt-1 text-sm" style={{ color: '#fca5a5' }}>{errors.subtype}</p>}
          </div>

          {/* Status */}
          <div>
            <label className="text-sm font-medium mb-2 block" style={adminTextSecondary}>状态</label>
            <select name="status" value={formData.status} onChange={handleChange}
              className="w-full px-4 py-3 rounded-lg text-sm focus:outline-none focus:ring-2 transition-all duration-300"
              style={{ background: 'var(--admin-bg-hover)', border: '1px solid var(--admin-border)', color: 'var(--admin-text)' }}
              disabled={isSubmitting}
              onFocus={e => { e.currentTarget.style.borderColor = 'rgba(6,214,240,0.4)'; }}
              onBlur={e => { e.currentTarget.style.borderColor = 'var(--admin-border)'; }}
            >
              <option value="正常" style={{ background: '#111118', color: '#f1f1f3' }}>正常</option>
              <option value="停用" style={{ background: '#111118', color: '#f1f1f3' }}>停用</option>
            </select>
          </div>
        </div>

        {/* Remark */}
        <div>
          <label className="text-sm font-medium mb-2 block" style={adminTextSecondary}>备注</label>
          <textarea name="remark" value={formData.remark || ''} onChange={handleChange} rows={4}
            className="w-full px-4 py-3 rounded-lg text-sm focus:outline-none focus:ring-2 transition-all duration-300 resize-none"
            style={{ background: 'var(--admin-bg-hover)', border: '1px solid var(--admin-border)', color: 'var(--admin-text)' }}
            placeholder="请输入备注信息" disabled={isSubmitting}
            onFocus={e => { e.currentTarget.style.borderColor = 'rgba(6,214,240,0.4)'; }}
            onBlur={e => { e.currentTarget.style.borderColor = 'var(--admin-border)'; }}
          />
        </div>

        {/* Buttons */}
        <div className="flex justify-end gap-4 pt-4">
          <button type="button" onClick={() => window.history.back()}
            className="px-6 py-3 rounded-lg transition-colors cursor-pointer"
            style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>
            取消
          </button>
          <button type="submit" disabled={isSubmitting}
            className="px-6 py-3 rounded-lg font-medium transition-all duration-300 cursor-pointer"
            style={isSubmitting
              ? { background: 'rgba(255,255,255,0.04)', color: 'var(--admin-text-muted)', cursor: 'not-allowed' }
              : { background: 'linear-gradient(135deg, #06d6f0, #a855f7)', color: '#fff' }
            }
            onMouseEnter={e => { if (!isSubmitting) e.currentTarget.style.boxShadow = '0 0 20px rgba(6,214,240,0.3)'; }}
            onMouseLeave={e => { if (!isSubmitting) e.currentTarget.style.boxShadow = 'none'; }}
          >
            {isSubmitting ? '提交中...' : submitLabel}
          </button>
        </div>
      </form>
    </div>
  );
}
