'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter, useParams } from 'next/navigation';
import Image from 'next/image';
import { apiClient, type ProductResponse, type ProductUpdateRequest } from '@/lib/api';
import FileUpload, { type FileUploadRef } from '@/components/FileUpload';

interface SeriesOption {
  id: number;
  name: string;
}

interface DictOption {
  code: string;
  name: string;
}

interface UploadedFileInfo {
  id?: number;
  fileUrl?: string;
  url?: string;
}

export default function AdminEditProduct() {
  const router = useRouter();
  const params = useParams();
  const productId = params.id as string;
  const numericId = parseInt(productId);
  const fileUploadRef = useRef<FileUploadRef>(null);

  const [product, setProduct] = useState<ProductResponse | null>(null);
  const [formData, setFormData] = useState<ProductUpdateRequest>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [uploadedImageUrls, setUploadedImageUrls] = useState<string[]>([]);
  const [uploadedFiles, setUploadedFiles] = useState<UploadedFileInfo[]>([]);

  // 下拉选项数据
  const [seriesOptions, setSeriesOptions] = useState<SeriesOption[]>([]);
  const [materials, setMaterials] = useState<DictOption[]>([]);
  const [installationMethods, setInstallationMethods] = useState<DictOption[]>([]);

  const textStyle = { color: 'var(--admin-text)' };
  const textSecondary = { color: 'var(--admin-text-secondary)' };
  const textMuted = { color: 'var(--admin-text-muted)' };

  const fetchDropdownOptions = useCallback(async () => {
    try {
      const [seriesRes, materialsRes, installRes] = await Promise.all([
        apiClient.getSeries(),
        apiClient.getMaterials(),
        apiClient.getInstallationMethods(),
      ]);
      if (seriesRes.success && seriesRes.data) {
        setSeriesOptions(seriesRes.data as unknown as SeriesOption[]);
      }
      if (materialsRes.success && materialsRes.data) {
        setMaterials(materialsRes.data as unknown as DictOption[]);
      }
      if (installRes.success && installRes.data) {
        setInstallationMethods(installRes.data as unknown as DictOption[]);
      }
    } catch (err) {
      console.error('获取下拉选项失败:', err);
    }
  }, []);

  const fetchProduct = useCallback(async () => {
    setLoading(true);
    try {
      const response = await apiClient.getProductById(numericId);
      if (response.success && response.data) {
        setProduct(response.data);
        setFormData({
          companyCode: response.data.companyCode,
          nameCn: response.data.nameCn,
          nameEn: response.data.nameEn,
          installationMethod: response.data.installationMethod,
          material: response.data.material,
          seriesId: response.data.seriesId,
          subtype: response.data.subtype,
          status: response.data.status,
          remark: response.data.remark,
          imagePath: response.data.imagePath,
        });
        // 加载已有图片（优先用 images 数组，回退到 imagePath）
        if (response.data.images && response.data.images.length > 0) {
          setUploadedImageUrls(response.data.images);
        } else if (response.data.imagePath) {
          setUploadedImageUrls([response.data.imagePath]);
        }
      }
    } catch {
      setErrors({ general: '获取产品信息失败' });
    } finally {
      setLoading(false);
    }
  }, [productId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 标准数据获取模式，与项目其他管理页面一致
    fetchProduct();
    fetchDropdownOptions();
  }, [fetchProduct, fetchDropdownOptions]);

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>
  ) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: name === 'seriesId' ? (value ? parseInt(value) : undefined) : value,
    }));
    if (errors[name]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[name];
        return next;
      });
    }
  };

  const handleUploadSuccess = (files: UploadedFileInfo[]) => {
    if (files.length > 0) {
      const newUrls = files.map((f: any) => f.fileUrl || f.url || '').filter(Boolean);
      setUploadedImageUrls(prev => [...prev, ...newUrls]);
      setUploadedFiles(prev => [...prev, ...files]);
    }
  };

  const removeUploadedImage = async (index: number) => {
    const file = uploadedFiles[index];
    if (file?.id) {
      try {
        await apiClient.deleteFile(file.id);
      } catch (err) {
        console.error('删除文件失败:', err);
      }
    }
    setUploadedImageUrls(prev => prev.filter((_, i) => i !== index));
    setUploadedFiles(prev => prev.filter((_, i) => i !== index));
  };

  const handleUploadError = (error: string) => {
    setErrors((prev) => ({ ...prev, image: error }));
  };

  const cleanUpUploadedFiles = async () => {
    for (const file of uploadedFiles) {
      if (file.id) {
        try {
          await apiClient.deleteFile(file.id);
        } catch (err) {
          console.error('清理已上传文件失败:', err);
        }
      }
    }
    setUploadedFiles([]);
    setUploadedImageUrls([]);
  };

  const validateForm = (): boolean => {
    const newErrors: Record<string, string> = {};
    if (!formData.companyCode?.trim()) newErrors.companyCode = '请输入产品编码';
    if (!formData.nameCn?.trim()) newErrors.nameCn = '请输入中文名称';
    if (!formData.nameEn?.trim()) newErrors.nameEn = '请输入英文名称';
    if (!formData.installationMethod?.trim()) newErrors.installationMethod = '请选择安装方式';
    if (!formData.material?.trim()) newErrors.material = '请选择材质';
    if (!formData.seriesId) newErrors.seriesId = '请选择产品系列';
    if (!formData.subtype?.trim()) newErrors.subtype = '请输入子类型';
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateForm()) return;

    setIsSubmitting(true);
    try {
      const finalFormData = { ...formData };
      let currentUploadedFiles: UploadedFileInfo[] = [];

      // 先上传新文件（如果有的话）
      if (fileUploadRef.current) {
        currentUploadedFiles = await fileUploadRef.current.uploadFiles();
        if (currentUploadedFiles.length > 0) {
          const newUrls = currentUploadedFiles.map((f: any) => f.fileUrl || f.url || '').filter(Boolean);
          setUploadedImageUrls(prev => [...prev, ...newUrls]);
          setUploadedFiles(prev => [...prev, ...currentUploadedFiles]);
          finalFormData.imagePaths = [...uploadedImageUrls, ...newUrls];
        } else {
          finalFormData.imagePaths = uploadedImageUrls;
        }
      } else {
        finalFormData.imagePaths = uploadedImageUrls;
      }

      const response = await apiClient.updateProduct(numericId, finalFormData);
      if (response.success) {
        router.push('/admin/products?updated=1');
      }
    } catch (err) {
      // 更新失败时清理已上传的文件
      await cleanUpUploadedFiles();
      setErrors({ general: err instanceof Error ? err.message : '更新产品失败' });
    } finally {
      setIsSubmitting(false);
    }
  };

  // ====== 无效 ID ======
  if (isNaN(numericId)) {
    return (
      <div className="text-center py-20">
        <svg className="w-16 h-16 mx-auto mb-4" style={textMuted} fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
        <h3 className="text-lg font-medium mb-2" style={textSecondary}>无效的产品 ID</h3>
        <p className="mb-6" style={textMuted}>请通过产品列表访问编辑页面</p>
        <button
          onClick={() => router.push('/admin/products')}
          className="inline-flex items-center gap-2 px-6 py-3 rounded-full transition-all duration-300 cursor-pointer"
          style={{ background: 'linear-gradient(135deg, #06d6f0, #a855f7)', color: '#fff' }}
          onMouseEnter={(e) => { e.currentTarget.style.boxShadow = '0 0 20px rgba(6,214,240,0.3)'; }}
          onMouseLeave={(e) => { e.currentTarget.style.boxShadow = 'none'; }}
        >
          返回产品列表
        </button>
      </div>
    );
  }

  // ====== 加载状态 ======
  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="text-center">
          <div
            className="animate-spin rounded-full h-12 w-12 border-b-2 mx-auto mb-4"
            style={{ borderColor: 'var(--admin-cyan)', borderBottomColor: 'transparent' }}
          />
          <p style={textSecondary}>加载产品信息...</p>
        </div>
      </div>
    );
  }

  // ====== 产品不存在 ======
  if (!product) {
    return (
      <div className="text-center py-20">
        <svg
          className="w-16 h-16 mx-auto mb-4"
          style={textMuted}
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M9.172 16.172a4 4 0 015.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
          />
        </svg>
        <h3 className="text-lg font-medium mb-2" style={textSecondary}>产品不存在</h3>
        <p className="mb-6" style={textMuted}>该产品可能已被删除或链接无效</p>
        <button
          onClick={() => router.push('/admin/products')}
          className="inline-flex items-center gap-2 px-6 py-3 rounded-full transition-all duration-300 cursor-pointer"
          style={{ background: 'linear-gradient(135deg, #06d6f0, #a855f7)', color: '#fff' }}
          onMouseEnter={(e) => { e.currentTarget.style.boxShadow = '0 0 20px rgba(6,214,240,0.3)'; }}
          onMouseLeave={(e) => { e.currentTarget.style.boxShadow = 'none'; }}
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
          </svg>
          返回产品列表
        </button>
      </div>
    );
  }

  // ====== 编辑表单 ======
  return (
    <div className="space-y-6">
      {/* 页头 */}
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-2xl font-bold" style={textStyle}>编辑产品</h1>
          <p className="text-sm mt-0.5" style={textMuted}>
            修改产品信息 · 编码: {product.companyCode}
          </p>
        </div>
        <button
          onClick={() => router.push('/admin/products')}
          className="inline-flex items-center gap-2 transition-colors cursor-pointer"
          style={{ color: 'var(--admin-text-muted)' }}
          onMouseEnter={(e) => { e.currentTarget.style.color = '#f1f1f3'; }}
          onMouseLeave={(e) => { e.currentTarget.style.color = 'var(--admin-text-muted)'; }}
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
          </svg>
          返回列表
        </button>
      </div>

      {/* 表单 */}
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
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* 产品图片 */}
            <div className="md:col-span-2">
              <label className="text-sm font-medium mb-2" style={textSecondary}>
                产品图片
              </label>
              <FileUpload
                ref={fileUploadRef}
                businessType="products"
                businessId={productId}
                accept="image/*"
                maxSize={10 * 1024 * 1024}
                maxFiles={5}
                autoUpload={false}
                onUploadSuccess={handleUploadSuccess}
                onUploadError={handleUploadError}
              />
              {errors.image && (
                <p className="mt-1 text-sm" style={{ color: '#fca5a5' }}>{errors.image}</p>
              )}
              {uploadedImageUrls.length > 0 && (
                <div className="mt-4">
                  <p className="text-sm mb-2" style={textSecondary}>
                    当前图片（{uploadedImageUrls.length} 张）：
                  </p>
                  <div className="flex flex-wrap gap-3">
                    {uploadedImageUrls.map((url, i) => (
                      <div key={i} className="relative group">
                        <div
                          className="relative w-24 h-24 rounded-lg overflow-hidden"
                          style={{ border: '1px solid var(--admin-border)' }}
                        >
                          <Image
                            src={url}
                            alt={`预览图 ${i + 1}`}
                            fill
                            className="object-cover"
                            unoptimized={url.startsWith('http')}
                            loading="lazy"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => removeUploadedImage(i)}
                          className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full flex items-center justify-center cursor-pointer opacity-0 group-hover:opacity-100 transition-opacity"
                          style={{ background: 'rgba(239,68,68,0.9)', color: '#fff' }}
                          title="移除"
                        >
                          <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M6 18L18 6M6 6l12 12" />
                          </svg>
                        </button>
                      </div>
                    ))}
                  </div>
                  <p className="text-sm mt-2" style={textMuted}>
                    点击上传区域可继续添加
                  </p>
                </div>
              )}
            </div>

            {/* 产品编码 */}
            <div>
              <label className="text-sm font-medium mb-2" style={textSecondary}>
                产品编码 <span style={{ color: '#f87171' }}>*</span>
              </label>
              <input
                type="text"
                name="companyCode"
                value={formData.companyCode || ''}
                onChange={handleChange}
                disabled={isSubmitting}
                className="w-full px-4 py-3 rounded-lg text-sm focus:outline-none focus:ring-2 transition-all duration-300"
                style={{
                  background: isSubmitting ? 'rgba(255,255,255,0.02)' : 'var(--admin-bg-hover)',
                  border: `1px solid ${errors.companyCode ? 'rgba(239,68,68,0.4)' : 'var(--admin-border)'}`,
                  color: isSubmitting ? 'var(--admin-text-muted)' : 'var(--admin-text)',
                }}
                onFocus={(e) => { if (!isSubmitting) e.currentTarget.style.borderColor = 'rgba(6,214,240,0.4)'; }}
                onBlur={(e) => { e.currentTarget.style.borderColor = errors.companyCode ? 'rgba(239,68,68,0.4)' : 'var(--admin-border)'; }}
                placeholder="请输入产品编码"
              />
              {errors.companyCode && (
                <p className="mt-1 text-sm" style={{ color: '#fca5a5' }}>{errors.companyCode}</p>
              )}
            </div>

            {/* 中文名称 */}
            <div>
              <label className="text-sm font-medium mb-2" style={textSecondary}>
                中文名称 <span style={{ color: '#f87171' }}>*</span>
              </label>
              <input
                type="text"
                name="nameCn"
                value={formData.nameCn || ''}
                onChange={handleChange}
                disabled={isSubmitting}
                className="w-full px-4 py-3 rounded-lg text-sm focus:outline-none focus:ring-2 transition-all duration-300"
                style={{
                  background: isSubmitting ? 'rgba(255,255,255,0.02)' : 'var(--admin-bg-hover)',
                  border: `1px solid ${errors.nameCn ? 'rgba(239,68,68,0.4)' : 'var(--admin-border)'}`,
                  color: isSubmitting ? 'var(--admin-text-muted)' : 'var(--admin-text)',
                }}
                onFocus={(e) => { if (!isSubmitting) e.currentTarget.style.borderColor = 'rgba(6,214,240,0.4)'; }}
                onBlur={(e) => { e.currentTarget.style.borderColor = errors.nameCn ? 'rgba(239,68,68,0.4)' : 'var(--admin-border)'; }}
                placeholder="请输入中文名称"
              />
              {errors.nameCn && (
                <p className="mt-1 text-sm" style={{ color: '#fca5a5' }}>{errors.nameCn}</p>
              )}
            </div>

            {/* 英文名称 */}
            <div>
              <label className="text-sm font-medium mb-2" style={textSecondary}>
                英文名称 <span style={{ color: '#f87171' }}>*</span>
              </label>
              <input
                type="text"
                name="nameEn"
                value={formData.nameEn || ''}
                onChange={handleChange}
                disabled={isSubmitting}
                className="w-full px-4 py-3 rounded-lg text-sm focus:outline-none focus:ring-2 transition-all duration-300"
                style={{
                  background: isSubmitting ? 'rgba(255,255,255,0.02)' : 'var(--admin-bg-hover)',
                  border: `1px solid ${errors.nameEn ? 'rgba(239,68,68,0.4)' : 'var(--admin-border)'}`,
                  color: isSubmitting ? 'var(--admin-text-muted)' : 'var(--admin-text)',
                }}
                onFocus={(e) => { if (!isSubmitting) e.currentTarget.style.borderColor = 'rgba(6,214,240,0.4)'; }}
                onBlur={(e) => { e.currentTarget.style.borderColor = errors.nameEn ? 'rgba(239,68,68,0.4)' : 'var(--admin-border)'; }}
                placeholder="请输入英文名称"
              />
              {errors.nameEn && (
                <p className="mt-1 text-sm" style={{ color: '#fca5a5' }}>{errors.nameEn}</p>
              )}
            </div>

            {/* 安装方式 - 下拉选择 */}
            <div>
              <label className="text-sm font-medium mb-2" style={textSecondary}>
                安装方式 <span style={{ color: '#f87171' }}>*</span>
              </label>
              <select
                name="installationMethod"
                value={formData.installationMethod || ''}
                onChange={handleChange}
                disabled={isSubmitting}
                className="w-full px-4 py-3 rounded-lg text-sm focus:outline-none focus:ring-2 transition-all duration-300"
                style={{
                  background: isSubmitting ? 'rgba(255,255,255,0.02)' : 'var(--admin-bg-hover)',
                  border: `1px solid ${errors.installationMethod ? 'rgba(239,68,68,0.4)' : 'var(--admin-border)'}`,
                  color: isSubmitting ? 'var(--admin-text-muted)' : 'var(--admin-text)',
                }}
                onFocus={(e) => { if (!isSubmitting) e.currentTarget.style.borderColor = 'rgba(6,214,240,0.4)'; }}
                onBlur={(e) => { e.currentTarget.style.borderColor = errors.installationMethod ? 'rgba(239,68,68,0.4)' : 'var(--admin-border)'; }}
              >
                <option value="" style={{ background: '#111118', color: '#f1f1f3' }}>请选择安装方式</option>
                {installationMethods.map((method) => (
                  <option key={method.code} value={method.code} style={{ background: '#111118', color: '#f1f1f3' }}>
                    {method.name} ({method.code})
                  </option>
                ))}
              </select>
              {errors.installationMethod && (
                <p className="mt-1 text-sm" style={{ color: '#fca5a5' }}>{errors.installationMethod}</p>
              )}
            </div>

            {/* 材质 - 下拉选择 */}
            <div>
              <label className="text-sm font-medium mb-2" style={textSecondary}>
                材质 <span style={{ color: '#f87171' }}>*</span>
              </label>
              <select
                name="material"
                value={formData.material || ''}
                onChange={handleChange}
                disabled={isSubmitting}
                className="w-full px-4 py-3 rounded-lg text-sm focus:outline-none focus:ring-2 transition-all duration-300"
                style={{
                  background: isSubmitting ? 'rgba(255,255,255,0.02)' : 'var(--admin-bg-hover)',
                  border: `1px solid ${errors.material ? 'rgba(239,68,68,0.4)' : 'var(--admin-border)'}`,
                  color: isSubmitting ? 'var(--admin-text-muted)' : 'var(--admin-text)',
                }}
                onFocus={(e) => { if (!isSubmitting) e.currentTarget.style.borderColor = 'rgba(6,214,240,0.4)'; }}
                onBlur={(e) => { e.currentTarget.style.borderColor = errors.material ? 'rgba(239,68,68,0.4)' : 'var(--admin-border)'; }}
              >
                <option value="" style={{ background: '#111118', color: '#f1f1f3' }}>请选择材质</option>
                {materials.map((mat) => (
                  <option key={mat.code} value={mat.code} style={{ background: '#111118', color: '#f1f1f3' }}>
                    {mat.name} ({mat.code})
                  </option>
                ))}
              </select>
              {errors.material && (
                <p className="mt-1 text-sm" style={{ color: '#fca5a5' }}>{errors.material}</p>
              )}
            </div>

            {/* 产品系列 - 下拉选择 */}
            <div>
              <label className="text-sm font-medium mb-2" style={textSecondary}>
                产品系列 <span style={{ color: '#f87171' }}>*</span>
              </label>
              <select
                name="seriesId"
                value={formData.seriesId || ''}
                onChange={handleChange}
                disabled={isSubmitting}
                className="w-full px-4 py-3 rounded-lg text-sm focus:outline-none focus:ring-2 transition-all duration-300"
                style={{
                  background: isSubmitting ? 'rgba(255,255,255,0.02)' : 'var(--admin-bg-hover)',
                  border: `1px solid ${errors.seriesId ? 'rgba(239,68,68,0.4)' : 'var(--admin-border)'}`,
                  color: isSubmitting ? 'var(--admin-text-muted)' : 'var(--admin-text)',
                }}
                onFocus={(e) => { if (!isSubmitting) e.currentTarget.style.borderColor = 'rgba(6,214,240,0.4)'; }}
                onBlur={(e) => { e.currentTarget.style.borderColor = errors.seriesId ? 'rgba(239,68,68,0.4)' : 'var(--admin-border)'; }}
              >
                <option value="" style={{ background: '#111118', color: '#f1f1f3' }}>请选择产品系列</option>
                {seriesOptions.map((series) => (
                  <option key={series.id} value={series.id} style={{ background: '#111118', color: '#f1f1f3' }}>
                    {series.name}
                  </option>
                ))}
              </select>
              {errors.seriesId && (
                <p className="mt-1 text-sm" style={{ color: '#fca5a5' }}>{errors.seriesId}</p>
              )}
            </div>

            {/* 子类型 */}
            <div>
              <label className="text-sm font-medium mb-2" style={textSecondary}>
                子类型 <span style={{ color: '#f87171' }}>*</span>
              </label>
              <input
                type="text"
                name="subtype"
                value={formData.subtype || ''}
                onChange={handleChange}
                disabled={isSubmitting}
                className="w-full px-4 py-3 rounded-lg text-sm focus:outline-none focus:ring-2 transition-all duration-300"
                style={{
                  background: isSubmitting ? 'rgba(255,255,255,0.02)' : 'var(--admin-bg-hover)',
                  border: `1px solid ${errors.subtype ? 'rgba(239,68,68,0.4)' : 'var(--admin-border)'}`,
                  color: isSubmitting ? 'var(--admin-text-muted)' : 'var(--admin-text)',
                }}
                onFocus={(e) => { if (!isSubmitting) e.currentTarget.style.borderColor = 'rgba(6,214,240,0.4)'; }}
                onBlur={(e) => { e.currentTarget.style.borderColor = errors.subtype ? 'rgba(239,68,68,0.4)' : 'var(--admin-border)'; }}
                placeholder="如：1条形、2条形、Gola C型"
              />
              {errors.subtype && (
                <p className="mt-1 text-sm" style={{ color: '#fca5a5' }}>{errors.subtype}</p>
              )}
            </div>

            {/* 状态 */}
            <div>
              <label className="text-sm font-medium mb-2" style={textSecondary}>
                状态
              </label>
              <select
                name="status"
                value={formData.status || '正常'}
                onChange={handleChange}
                disabled={isSubmitting}
                className="w-full px-4 py-3 rounded-lg text-sm focus:outline-none focus:ring-2 transition-all duration-300"
                style={{
                  background: isSubmitting ? 'rgba(255,255,255,0.02)' : 'var(--admin-bg-hover)',
                  border: '1px solid var(--admin-border)',
                  color: isSubmitting ? 'var(--admin-text-muted)' : 'var(--admin-text)',
                }}
                onFocus={(e) => { if (!isSubmitting) e.currentTarget.style.borderColor = 'rgba(6,214,240,0.4)'; }}
                onBlur={(e) => { e.currentTarget.style.borderColor = 'var(--admin-border)'; }}
              >
                <option value="正常" style={{ background: '#111118', color: '#f1f1f3' }}>正常</option>
                <option value="测试中" style={{ background: '#111118', color: '#f1f1f3' }}>测试中</option>
                <option value="停产" style={{ background: '#111118', color: '#f1f1f3' }}>停产</option>
              </select>
            </div>
          </div>

          {/* 备注 */}
          <div>
            <label className="text-sm font-medium mb-2" style={textSecondary}>
              备注
            </label>
            <textarea
              name="remark"
              value={formData.remark || ''}
              onChange={handleChange}
              rows={4}
              disabled={isSubmitting}
              className="w-full px-4 py-3 rounded-lg text-sm focus:outline-none focus:ring-2 transition-all duration-300 resize-none"
              style={{
                background: isSubmitting ? 'rgba(255,255,255,0.02)' : 'var(--admin-bg-hover)',
                border: '1px solid var(--admin-border)',
                color: isSubmitting ? 'var(--admin-text-muted)' : 'var(--admin-text)',
              }}
              onFocus={(e) => { if (!isSubmitting) e.currentTarget.style.borderColor = 'rgba(6,214,240,0.4)'; }}
              onBlur={(e) => { e.currentTarget.style.borderColor = 'var(--admin-border)'; }}
              placeholder="如：工厂推荐新品、样品测试中、客户定制款"
            />
          </div>

          {/* 操作按钮 */}
          <div className="flex justify-end gap-4 pt-4" style={{ borderTop: '1px solid var(--admin-border)' }}>
            <button
              type="button"
              onClick={() => router.push('/admin/products')}
              disabled={isSubmitting}
              className="px-6 py-3 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
              style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}
            >
              取消
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-8 py-3 rounded-lg font-medium transition-all duration-300 cursor-pointer"
              style={isSubmitting
                ? { background: 'rgba(255,255,255,0.04)', color: 'var(--admin-text-muted)', cursor: 'not-allowed' }
                : { background: 'linear-gradient(135deg, #06d6f0, #a855f7)', color: '#fff' }
              }
              onMouseEnter={(e) => {
                if (!isSubmitting) e.currentTarget.style.boxShadow = '0 0 20px rgba(6,214,240,0.3)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.boxShadow = 'none';
              }}
            >
              {isSubmitting ? (
                <span className="flex items-center gap-2">
                  <div className="animate-spin rounded-full h-4 w-4 border-b-2" style={{ borderColor: 'var(--admin-text-muted)', borderBottomColor: 'transparent' }} />
                  更新中...
                </span>
              ) : (
                '更新产品'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
