'use client';

import { useState, useEffect, useRef } from 'react';
import FileUpload, { FileUploadRef, type UploadedFile } from '@/components/FileUpload';
import { apiClient } from '@/lib/api';
import { adminText, adminTextSecondary, adminTextMuted } from '@/lib/admin-theme';

export interface ProductFormData {
  companyCode: string; nameCn: string; nameEn: string; installationMethod: string;
  material: string; seriesId: number; subtype: string; status: string; creator?: string; remark?: string;
}

interface Props {
  initialData?: ProductFormData;
  existingImages?: string[];
  onSubmit: (data: ProductFormData, uploadedUrls: string[]) => Promise<void>;
  isSubmitting?: boolean;
  submitLabel?: string;
}

export default function ProductForm({ initialData, existingImages = [], onSubmit, isSubmitting = false, submitLabel = '保存' }: Props) {
  const fileUploadRef = useRef<FileUploadRef>(null);
  const [formData, setFormData] = useState<ProductFormData>(initialData || { companyCode: '', nameCn: '', nameEn: '', installationMethod: '', material: '', seriesId: 0, subtype: '', status: '正常', remark: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [uploadedImageUrls, setUploadedImageUrls] = useState<string[]>(existingImages);
  const [uploadedFiles, setUploadedFiles] = useState<UploadedFile[]>([]);
  const [seriesOptions, setSeriesOptions] = useState<{ id: number; name: string }[]>([]);
  const [materialOptions, setMaterialOptions] = useState<{ code: string; name: string }[]>([]);
  const [installOptions, setInstallOptions] = useState<{ code: string; name: string }[]>([]);

  const initRef = useRef(false);
  useEffect(() => { if (initialData && !initRef.current) { setFormData(initialData); setUploadedImageUrls(existingImages); initRef.current = true; } }, []);

  useEffect(() => {
    apiClient.getSeries().then(res => { if (res.success && res.data) { const list = res.data as { id: number; name: string }[]; setSeriesOptions(list); if (list.length > 0 && !initialData?.seriesId) setFormData(prev => ({ ...prev, seriesId: list[0].id })); } }).catch(err => console.error('Failed to load series:', err));
    apiClient.getMaterials().then(res => { if (res.success && res.data) setMaterialOptions(res.data as { code: string; name: string }[]); }).catch(err => console.error('Failed to load materials:', err));
    apiClient.getInstallationMethods().then(res => { if (res.success && res.data) setInstallOptions(res.data as { code: string; name: string }[]); }).catch(err => console.error('Failed to load install methods:', err));
  }, []);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: name === 'seriesId' ? (value ? parseInt(value) : 0) : value }));
    if (errors[name]) setErrors(prev => { const n = { ...prev }; delete n[name]; return n; });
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
    if (!existingImages.includes(targetUrl)) {
      const file = uploadedFiles.find((f) => (f.fileUrl || f.url) === targetUrl);
      if (file?.id) { try { await apiClient.deleteFile(file.id); } catch { console.error('Failed to delete file:', file.id); } }
    }
    setUploadedImageUrls(prev => prev.filter((_, i) => i !== index));
    setUploadedFiles(prev => prev.filter((f) => (f.fileUrl || f.url) !== targetUrl));
  };

  const moveImage = (from: number, to: number) => {
    setUploadedImageUrls(prev => { const arr = [...prev]; const [m] = arr.splice(from, 1); arr.splice(to, 0, m); return arr; });
  };

  const setPrimary = (index: number) => {
    setUploadedImageUrls(prev => { const arr = [...prev]; const [m] = arr.splice(index, 1); arr.unshift(m); return arr; });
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
    e.preventDefault(); if (!validate()) return;
    try {
      let finalUrls = [...uploadedImageUrls];
      if (fileUploadRef.current) { const pending = await fileUploadRef.current.uploadFiles(); if (pending.length > 0) { const pendingUrls = pending.map((f) => f.fileUrl || f.url).filter((u): u is string => Boolean(u)); finalUrls = [...finalUrls, ...pendingUrls]; setUploadedImageUrls(finalUrls); setUploadedFiles(prev => [...prev, ...pending]); } }
      await onSubmit(formData, finalUrls);
    } catch (err) { setErrors(prev => ({ ...prev, general: err instanceof Error ? err.message : '操作失败' })); }
  };

  const inputStyle = (field: string): React.CSSProperties => ({ background: 'var(--admin-bg-hover)', border: `1px solid ${errors[field] ? 'rgba(239,68,68,0.4)' : 'var(--admin-border)'}`, color: 'var(--admin-text)' });

  return (
    <div className="admin-card p-6">
      {errors.general && <div className="p-4 rounded-2xl text-sm flex items-center gap-2 mb-6" style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.2)', color: '#fca5a5' }}><svg className="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>{errors.general}</div>}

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
            <input type="text" name="companyCode" value={formData.companyCode} onChange={handleChange} className="w-full px-4 py-3 rounded-2xl text-sm focus:outline-none focus:ring-2 transition-all duration-300" style={inputStyle('companyCode')} placeholder="请输入产品编码" disabled={isSubmitting} onFocus={e => e.currentTarget.style.borderColor = 'rgba(37,99,235,0.4)'} onBlur={e => { handleCompanyCodeBlur(); e.currentTarget.style.borderColor = errors.companyCode ? 'rgba(239,68,68,0.4)' : 'var(--admin-border)'; }} />
            {errors.companyCode && <p className="mt-1 text-sm" style={{ color: '#fca5a5' }}>{errors.companyCode}</p>}
          </div>
          <div>
            <label className="text-sm font-medium mb-2 block" style={adminTextSecondary}>中文名称 <span style={{ color: '#f87171' }}>*</span></label>
            <input type="text" name="nameCn" value={formData.nameCn} onChange={handleChange} className="w-full px-4 py-3 rounded-2xl text-sm focus:outline-none focus:ring-2 transition-all duration-300" style={inputStyle('nameCn')} placeholder="请输入中文名称" disabled={isSubmitting} onFocus={e => e.currentTarget.style.borderColor = 'rgba(37,99,235,0.4)'} onBlur={e => e.currentTarget.style.borderColor = errors.nameCn ? 'rgba(239,68,68,0.4)' : 'var(--admin-border)'} />
            {errors.nameCn && <p className="mt-1 text-sm" style={{ color: '#fca5a5' }}>{errors.nameCn}</p>}
          </div>
          <div>
            <label className="text-sm font-medium mb-2 block" style={adminTextSecondary}>英文名称 <span style={{ color: '#f87171' }}>*</span></label>
            <input type="text" name="nameEn" value={formData.nameEn} onChange={handleChange} className="w-full px-4 py-3 rounded-2xl text-sm focus:outline-none focus:ring-2 transition-all duration-300" style={inputStyle('nameEn')} placeholder="请输入英文名称" disabled={isSubmitting} onFocus={e => e.currentTarget.style.borderColor = 'rgba(37,99,235,0.4)'} onBlur={e => e.currentTarget.style.borderColor = errors.nameEn ? 'rgba(239,68,68,0.4)' : 'var(--admin-border)'} />
            {errors.nameEn && <p className="mt-1 text-sm" style={{ color: '#fca5a5' }}>{errors.nameEn}</p>}
          </div>
          <div>
            <label className="text-sm font-medium mb-2 block" style={adminTextSecondary}>安装方式 <span style={{ color: '#f87171' }}>*</span></label>
            <select name="installationMethod" value={formData.installationMethod} onChange={handleChange} className="w-full px-4 py-3 rounded-2xl text-sm focus:outline-none focus:ring-2 transition-all duration-300" style={inputStyle('installationMethod')} disabled={isSubmitting} onFocus={e => e.currentTarget.style.borderColor = 'rgba(37,99,235,0.4)'} onBlur={e => e.currentTarget.style.borderColor = errors.installationMethod ? 'rgba(239,68,68,0.4)' : 'var(--admin-border)'}>
              <option value="" style={{ background: '#111118', color: '#f1f1f3' }}>请选择安装方式</option>
              {installOptions.map(o => <option key={o.code} value={o.code} style={{ background: '#111118', color: '#f1f1f3' }}>{o.name} ({o.code})</option>)}
            </select>
            {errors.installationMethod && <p className="mt-1 text-sm" style={{ color: '#fca5a5' }}>{errors.installationMethod}</p>}
          </div>
          <div>
            <label className="text-sm font-medium mb-2 block" style={adminTextSecondary}>材质 <span style={{ color: '#f87171' }}>*</span></label>
            <select name="material" value={formData.material} onChange={handleChange} className="w-full px-4 py-3 rounded-2xl text-sm focus:outline-none focus:ring-2 transition-all duration-300" style={inputStyle('material')} disabled={isSubmitting} onFocus={e => e.currentTarget.style.borderColor = 'rgba(37,99,235,0.4)'} onBlur={e => e.currentTarget.style.borderColor = errors.material ? 'rgba(239,68,68,0.4)' : 'var(--admin-border)'}>
              <option value="" style={{ background: '#111118', color: '#f1f1f3' }}>请选择材质</option>
              {materialOptions.map(o => <option key={o.code} value={o.code} style={{ background: '#111118', color: '#f1f1f3' }}>{o.name} ({o.code})</option>)}
            </select>
            {errors.material && <p className="mt-1 text-sm" style={{ color: '#fca5a5' }}>{errors.material}</p>}
          </div>
          <div>
            <label className="text-sm font-medium mb-2 block" style={adminTextSecondary}>产品系列 <span style={{ color: '#f87171' }}>*</span></label>
            <select name="seriesId" value={formData.seriesId} onChange={handleChange} className="w-full px-4 py-3 rounded-2xl text-sm focus:outline-none focus:ring-2 transition-all duration-300" style={inputStyle('seriesId')} disabled={isSubmitting} onFocus={e => e.currentTarget.style.borderColor = 'rgba(37,99,235,0.4)'} onBlur={e => e.currentTarget.style.borderColor = errors.seriesId ? 'rgba(239,68,68,0.4)' : 'var(--admin-border)'}>
              <option value="" style={{ background: '#111118', color: '#f1f1f3' }}>请选择产品系列</option>
              {seriesOptions.map(o => <option key={o.id} value={o.id} style={{ background: '#111118', color: '#f1f1f3' }}>{o.name}</option>)}
            </select>
            {errors.seriesId && <p className="mt-1 text-sm" style={{ color: '#fca5a5' }}>{errors.seriesId}</p>}
          </div>
          <div>
            <label className="text-sm font-medium mb-2 block" style={adminTextSecondary}>子类型 <span style={{ color: '#f87171' }}>*</span></label>
            <input type="text" name="subtype" value={formData.subtype} onChange={handleChange} className="w-full px-4 py-3 rounded-2xl text-sm focus:outline-none focus:ring-2 transition-all duration-300" style={inputStyle('subtype')} placeholder="请输入子类型" disabled={isSubmitting} onFocus={e => e.currentTarget.style.borderColor = 'rgba(37,99,235,0.4)'} onBlur={e => e.currentTarget.style.borderColor = errors.subtype ? 'rgba(239,68,68,0.4)' : 'var(--admin-border)'} />
            {errors.subtype && <p className="mt-1 text-sm" style={{ color: '#fca5a5' }}>{errors.subtype}</p>}
          </div>
          <div>
            <label className="text-sm font-medium mb-2 block" style={adminTextSecondary}>状态</label>
            <select name="status" value={formData.status} onChange={handleChange} className="w-full px-4 py-3 rounded-2xl text-sm focus:outline-none focus:ring-2 transition-all duration-300" style={{ background: 'var(--admin-bg-hover)', border: '1px solid var(--admin-border)', color: 'var(--admin-text)' }} disabled={isSubmitting}>
              <option value="正常" style={{ background: '#111118', color: '#f1f1f3' }}>正常</option>
              <option value="停用" style={{ background: '#111118', color: '#f1f1f3' }}>停用</option>
            </select>
          </div>
        </div>
        <div>
          <label className="text-sm font-medium mb-2 block" style={adminTextSecondary}>备注</label>
          <textarea name="remark" value={formData.remark || ''} onChange={handleChange} rows={4} className="w-full px-4 py-3 rounded-2xl text-sm focus:outline-none focus:ring-2 transition-all duration-300 resize-none" style={{ background: 'var(--admin-bg-hover)', border: '1px solid var(--admin-border)', color: 'var(--admin-text)' }} placeholder="请输入备注信息" disabled={isSubmitting} />
        </div>
        <div className="flex justify-end gap-4 pt-4">
          <button type="button" onClick={() => window.history.back()} className="px-6 py-3 rounded-2xl transition-colors cursor-pointer" style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>取消</button>
          <button type="submit" disabled={isSubmitting} className="px-6 py-3 rounded-2xl font-medium transition-all duration-300 cursor-pointer" style={isSubmitting ? { background: 'rgba(255,255,255,0.04)', color: 'var(--admin-text-muted)', cursor: 'not-allowed' } : { background: 'linear-gradient(135deg, #06d6f0, #a855f7)', color: '#fff' }}>{isSubmitting ? '提交中...' : submitLabel}</button>
        </div>
      </form>
    </div>
  );
}
