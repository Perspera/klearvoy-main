'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { apiClient, ProductCreateRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import FileUpload, { FileUploadRef } from '@/components/FileUpload';

interface SeriesOption {
  id: number;
  name: string;
}

export default function AdminAddProduct() {
  const router = useRouter();
  const { user } = useAuth();
  const fileUploadRef = useRef<FileUploadRef>(null);
  const [formData, setFormData] = useState<ProductCreateRequest>({
    companyCode: '',
    nameCn: '',
    nameEn: '',
    installationMethod: '',
    material: '',
    seriesId: 1,
    subtype: '',
    status: '正常',
    creator: '',
  });

  // 设置创建者名称
  useEffect(() => {
    if (user?.name) {
      setFormData(prev => ({ ...prev, creator: user.name }));
    }
  }, [user?.name]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [uploadedImageUrls, setUploadedImageUrls] = useState<string[]>([]);
  const [uploadedFiles, setUploadedFiles] = useState<any[]>([]);

  const [seriesOptions, setSeriesOptions] = useState<SeriesOption[]>([]);
  const [materials, setMaterials] = useState<{ code: string; name: string }[]>([]);
  const [installationMethods, setInstallationMethods] = useState<{ code: string; name: string }[]>([]);

  const textStyle = { color: 'var(--admin-text)' };
  const textSecondary = { color: 'var(--admin-text-secondary)' };
  const textMuted = { color: 'var(--admin-text-muted)' };

  useEffect(() => {
    fetchSeries();
    fetchMaterials();
    fetchInstallationMethods();
  }, []);

  const fetchSeries = async () => {
    try {
      const response = await apiClient.getSeries();
      if (response.success && response.data) {
        const data = response.data as SeriesOption[];
        setSeriesOptions(data);
        if (data.length > 0) {
          setFormData(prev => ({ ...prev, seriesId: data[0].id }));
        }
      }
    } catch (error) {
      console.error('获取系列列表失败:', error);
    }
  };

  const fetchMaterials = async () => {
    try {
      const response = await apiClient.getMaterials();
      if (response.success && response.data) {
        setMaterials(response.data as { code: string; name: string }[]);
      }
    } catch (error) {
      console.error('获取材质列表失败:', error);
    }
  };

  const fetchInstallationMethods = async () => {
    try {
      const response = await apiClient.getInstallationMethods();
      if (response.success && response.data) {
        setInstallationMethods(response.data as { code: string; name: string }[]);
      }
    } catch (error) {
      console.error('获取安装方式列表失败:', error);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    
    setFormData(prev => ({
      ...prev,
      [name]: name === 'seriesId' ? (value ? parseInt(value) : 1) : value,
    }));
    
    if (errors[name]) {
      setErrors(prev => {
        const newErrors = { ...prev };
        delete newErrors[name];
        return newErrors;
      });
    }
  };

  const handleUploadSuccess = (files: any[]) => {
    if (files.length > 0) {
      const newUrls = files.map((f: any) => f.fileUrl || f.url).filter(Boolean);
      setUploadedImageUrls(prev => [...prev, ...newUrls]);
      setUploadedFiles(prev => [...prev, ...files]);
    }
  };

  const removeUploadedImage = async (index: number) => {
    const file = uploadedFiles[index];
    if (file?.id) {
      try {
        await apiClient.deleteFile(file.id);
      } catch (error) {
        console.error('删除文件失败:', error);
      }
    }
    setUploadedImageUrls(prev => prev.filter((_, i) => i !== index));
    setUploadedFiles(prev => prev.filter((_, i) => i !== index));
  };

  const cleanUpUploadedFiles = async () => {
    for (const file of uploadedFiles) {
      if (file.id) {
        try {
          await apiClient.deleteFile(file.id);
        } catch (error) {
          console.error('清理已上传文件失败:', error);
        }
      }
    }
    setUploadedFiles([]);
    setUploadedImageUrls([]);
  };

  const handleUploadError = (error: string) => {
    setErrors(prev => ({ ...prev, image: error }));
  };

  const handleCompanyCodeBlur = async () => {
    const code = formData.companyCode.trim();
    if (!code) return;
    try {
      const res = await apiClient.checkCompanyCodeExists(code);
      if (res.success && res.data) {
        setErrors(prev => ({ ...prev, companyCode: '该产品编码已存在' }));
      } else {
        setErrors(prev => {
          const next = { ...prev };
          if (next.companyCode === '该产品编码已存在') delete next.companyCode;
          return next;
        });
      }
    } catch {
      // 校验接口失败不阻塞操作
    }
  };

  const validateForm = () => {
    const newErrors: Record<string, string> = {};
    if (!formData.companyCode.trim()) newErrors.companyCode = '请输入产品编码';
    if (!formData.nameCn.trim()) newErrors.nameCn = '请输入中文名称';
    if (!formData.nameEn.trim()) newErrors.nameEn = '请输入英文名称';
    if (!formData.installationMethod.trim()) newErrors.installationMethod = '请选择安装方式';
    if (!formData.material.trim()) newErrors.material = '请选择材质';
    if (!formData.seriesId) newErrors.seriesId = '请选择产品系列';
    if (!formData.subtype.trim()) newErrors.subtype = '请输入子类型';
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateForm()) return;

    // 确保 creator 有值
    if (!formData.creator && user?.name) {
      formData.creator = user.name;
    }

    setIsSubmitting(true);
    try {
      let finalFormData = { ...formData };
      let currentUploadedFiles: any[] = [];

      // 先上传文件
      if (fileUploadRef.current) {
        currentUploadedFiles = await fileUploadRef.current.uploadFiles();
        if (currentUploadedFiles.length > 0) {
          const newUrls = currentUploadedFiles.map((f: any) => f.fileUrl || f.url).filter(Boolean);
          setUploadedImageUrls(prev => [...prev, ...newUrls]);
          setUploadedFiles(prev => [...prev, ...currentUploadedFiles]);
          finalFormData.imagePaths = [...uploadedImageUrls, ...newUrls];
        } else {
          finalFormData.imagePaths = uploadedImageUrls;
        }
      } else {
        finalFormData.imagePaths = uploadedImageUrls;
      }

      // 然后创建产品
      const response = await apiClient.createProduct(finalFormData);
      if (response.success) {
        // 通过 URL 参数传递成功信息
        router.push('/admin/products?created=1');
      }
    } catch (error: any) {
      // 产品创建失败时，清理已上传的文件
      await cleanUpUploadedFiles();
      setErrors({ general: error.message || '添加产品失败' });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-2xl font-bold" style={textStyle}>添加产品</h1>
          <p className="text-sm mt-0.5" style={textMuted}>创建新的产品信息</p>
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
            <div className="md:col-span-2">
              <label className="text-sm font-medium mb-2" style={textSecondary}>
                产品图片
              </label>
              <FileUpload
                ref={fileUploadRef}
                businessType="products"
                businessId={`temp_${Date.now()}`}
                accept="image/*"
                maxSize={10 * 1024 * 1024}
                maxFiles={5}
                autoUpload={false}
                onUploadSuccess={handleUploadSuccess}
                onUploadError={handleUploadError}
              />
              {errors.image && <p className="mt-1 text-sm" style={{ color: '#fca5a5' }}>{errors.image}</p>}
              {uploadedImageUrls.length > 0 && (
                <div className="mt-4">
                  <p className="text-sm mb-2" style={textSecondary}>
                    已上传 {uploadedImageUrls.length} 张图片：
                  </p>
                  <div className="flex flex-wrap gap-3">
                    {uploadedImageUrls.map((url, i) => (
                      <div key={i} className="relative group">
                        <img
                          src={url}
                          alt={`预览图 ${i + 1}`}
                          className="w-24 h-24 object-cover rounded-lg"
                          style={{ border: '1px solid var(--admin-border)' }}
                          loading="lazy"
                        />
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
                  <p className="text-sm mt-2" style={textMuted}>点击上传区域可继续添加</p>
                </div>
              )}
            </div>

            <div>
              <label className="text-sm font-medium mb-2" style={textSecondary}>
                产品编码 <span style={{ color: '#f87171' }}>*</span>
              </label>
              <input
                type="text"
                name="companyCode"
                value={formData.companyCode}
                onChange={handleChange}
                onBlur={handleCompanyCodeBlur}
                className="w-full px-4 py-3 rounded-lg text-sm focus:outline-none focus:ring-2 transition-all duration-300"
                style={{
                  background: 'var(--admin-bg-hover)',
                  border: `1px solid ${errors.companyCode ? 'rgba(239,68,68,0.4)' : 'var(--admin-border)'}`,
                  color: 'var(--admin-text)',
                }}
                placeholder="请输入产品编码"
                disabled={isSubmitting}
              />
              {errors.companyCode && <p className="mt-1 text-sm" style={{ color: '#fca5a5' }}>{errors.companyCode}</p>}
            </div>

            <div>
              <label className="text-sm font-medium mb-2" style={textSecondary}>
                中文名称 <span style={{ color: '#f87171' }}>*</span>
              </label>
              <input
                type="text"
                name="nameCn"
                value={formData.nameCn}
                onChange={handleChange}
                className="w-full px-4 py-3 rounded-lg text-sm focus:outline-none focus:ring-2 transition-all duration-300"
                style={{
                  background: 'var(--admin-bg-hover)',
                  border: `1px solid ${errors.nameCn ? 'rgba(239,68,68,0.4)' : 'var(--admin-border)'}`,
                  color: 'var(--admin-text)',
                }}
                onFocus={(e) => { e.currentTarget.style.borderColor = 'rgba(6,214,240,0.4)'; }}
                onBlur={(e) => { e.currentTarget.style.borderColor = errors.nameCn ? 'rgba(239,68,68,0.4)' : 'var(--admin-border)'; }}
                placeholder="请输入中文名称"
              />
              {errors.nameCn && <p className="mt-1 text-sm" style={{ color: '#fca5a5' }}>{errors.nameCn}</p>}
            </div>

            <div>
              <label className="text-sm font-medium mb-2" style={textSecondary}>
                英文名称 <span style={{ color: '#f87171' }}>*</span>
              </label>
              <input
                type="text"
                name="nameEn"
                value={formData.nameEn}
                onChange={handleChange}
                className="w-full px-4 py-3 rounded-lg text-sm focus:outline-none focus:ring-2 transition-all duration-300"
                style={{
                  background: 'var(--admin-bg-hover)',
                  border: `1px solid ${errors.nameEn ? 'rgba(239,68,68,0.4)' : 'var(--admin-border)'}`,
                  color: 'var(--admin-text)',
                }}
                onFocus={(e) => { e.currentTarget.style.borderColor = 'rgba(6,214,240,0.4)'; }}
                onBlur={(e) => { e.currentTarget.style.borderColor = errors.nameEn ? 'rgba(239,68,68,0.4)' : 'var(--admin-border)'; }}
                placeholder="请输入英文名称"
              />
              {errors.nameEn && <p className="mt-1 text-sm" style={{ color: '#fca5a5' }}>{errors.nameEn}</p>}
            </div>

            <div>
              <label className="text-sm font-medium mb-2" style={textSecondary}>
                安装方式 <span style={{ color: '#f87171' }}>*</span>
              </label>
              <select
                name="installationMethod"
                value={formData.installationMethod}
                onChange={handleChange}
                className="w-full px-4 py-3 rounded-lg text-sm focus:outline-none focus:ring-2 transition-all duration-300"
                style={{
                  background: 'var(--admin-bg-hover)',
                  border: `1px solid ${errors.installationMethod ? 'rgba(239,68,68,0.4)' : 'var(--admin-border)'}`,
                  color: 'var(--admin-text)',
                }}
                onFocus={(e) => { e.currentTarget.style.borderColor = 'rgba(6,214,240,0.4)'; }}
                onBlur={(e) => { e.currentTarget.style.borderColor = errors.installationMethod ? 'rgba(239,68,68,0.4)' : 'var(--admin-border)'; }}
              >
                <option value="" style={{ background: '#111118', color: '#f1f1f3' }}>请选择安装方式</option>
                {installationMethods.map((method) => (
                  <option key={method.code} value={method.code} style={{ background: '#111118', color: '#f1f1f3' }}>
                    {method.name} ({method.code})
                  </option>
                ))}
              </select>
              {errors.installationMethod && <p className="mt-1 text-sm" style={{ color: '#fca5a5' }}>{errors.installationMethod}</p>}
            </div>

            <div>
              <label className="text-sm font-medium mb-2" style={textSecondary}>
                材质 <span style={{ color: '#f87171' }}>*</span>
              </label>
              <select
                name="material"
                value={formData.material}
                onChange={handleChange}
                className="w-full px-4 py-3 rounded-lg text-sm focus:outline-none focus:ring-2 transition-all duration-300"
                style={{
                  background: 'var(--admin-bg-hover)',
                  border: `1px solid ${errors.material ? 'rgba(239,68,68,0.4)' : 'var(--admin-border)'}`,
                  color: 'var(--admin-text)',
                }}
                onFocus={(e) => { e.currentTarget.style.borderColor = 'rgba(6,214,240,0.4)'; }}
                onBlur={(e) => { e.currentTarget.style.borderColor = errors.material ? 'rgba(239,68,68,0.4)' : 'var(--admin-border)'; }}
              >
                <option value="" style={{ background: '#111118', color: '#f1f1f3' }}>请选择材质</option>
                {materials.map((material) => (
                  <option key={material.code} value={material.code} style={{ background: '#111118', color: '#f1f1f3' }}>
                    {material.name} ({material.code})
                  </option>
                ))}
              </select>
              {errors.material && <p className="mt-1 text-sm" style={{ color: '#fca5a5' }}>{errors.material}</p>}
            </div>

            <div>
              <label className="text-sm font-medium mb-2" style={textSecondary}>
                产品系列 <span style={{ color: '#f87171' }}>*</span>
              </label>
              <select
                name="seriesId"
                value={formData.seriesId}
                onChange={handleChange}
                className="w-full px-4 py-3 rounded-lg text-sm focus:outline-none focus:ring-2 transition-all duration-300"
                style={{
                  background: 'var(--admin-bg-hover)',
                  border: `1px solid ${errors.seriesId ? 'rgba(239,68,68,0.4)' : 'var(--admin-border)'}`,
                  color: 'var(--admin-text)',
                }}
                onFocus={(e) => { e.currentTarget.style.borderColor = 'rgba(6,214,240,0.4)'; }}
                onBlur={(e) => { e.currentTarget.style.borderColor = errors.seriesId ? 'rgba(239,68,68,0.4)' : 'var(--admin-border)'; }}
              >
                <option value="" style={{ background: '#111118', color: '#f1f1f3' }}>请选择产品系列</option>
                {seriesOptions.map((series) => (
                  <option key={series.id} value={series.id} style={{ background: '#111118', color: '#f1f1f3' }}>
                    {series.name}
                  </option>
                ))}
              </select>
              {errors.seriesId && <p className="mt-1 text-sm" style={{ color: '#fca5a5' }}>{errors.seriesId}</p>}
            </div>

            <div>
              <label className="text-sm font-medium mb-2" style={textSecondary}>
                子类型 <span style={{ color: '#f87171' }}>*</span>
              </label>
              <input
                type="text"
                name="subtype"
                value={formData.subtype}
                onChange={handleChange}
                className="w-full px-4 py-3 rounded-lg text-sm focus:outline-none focus:ring-2 transition-all duration-300"
                style={{
                  background: 'var(--admin-bg-hover)',
                  border: `1px solid ${errors.subtype ? 'rgba(239,68,68,0.4)' : 'var(--admin-border)'}`,
                  color: 'var(--admin-text)',
                }}
                onFocus={(e) => { e.currentTarget.style.borderColor = 'rgba(6,214,240,0.4)'; }}
                onBlur={(e) => { e.currentTarget.style.borderColor = errors.subtype ? 'rgba(239,68,68,0.4)' : 'var(--admin-border)'; }}
                placeholder="请输入子类型"
              />
              {errors.subtype && <p className="mt-1 text-sm" style={{ color: '#fca5a5' }}>{errors.subtype}</p>}
            </div>

            <div>
              <label className="text-sm font-medium mb-2" style={textSecondary}>
                状态
              </label>
              <select
                name="status"
                value={formData.status}
                onChange={handleChange}
                className="w-full px-4 py-3 rounded-lg text-sm focus:outline-none focus:ring-2 transition-all duration-300"
                style={{
                  background: 'var(--admin-bg-hover)',
                  border: '1px solid var(--admin-border)',
                  color: 'var(--admin-text)',
                }}
                onFocus={(e) => { e.currentTarget.style.borderColor = 'rgba(6,214,240,0.4)'; }}
                onBlur={(e) => { e.currentTarget.style.borderColor = 'var(--admin-border)'; }}
              >
                <option value="正常" style={{ background: '#111118', color: '#f1f1f3' }}>正常</option>
                <option value="停用" style={{ background: '#111118', color: '#f1f1f3' }}>停用</option>
              </select>
            </div>
          </div>

          <div>
            <label className="text-sm font-medium mb-2" style={textSecondary}>
              备注
            </label>
            <textarea
              name="remark"
              value={formData.remark}
              onChange={handleChange}
              rows={4}
              className="w-full px-4 py-3 rounded-lg text-sm focus:outline-none focus:ring-2 transition-all duration-300 resize-none"
              style={{
                background: 'var(--admin-bg-hover)',
                border: '1px solid var(--admin-border)',
                color: 'var(--admin-text)',
              }}
              onFocus={(e) => { e.currentTarget.style.borderColor = 'rgba(6,214,240,0.4)'; }}
              onBlur={(e) => { e.currentTarget.style.borderColor = 'var(--admin-border)'; }}
              placeholder="请输入备注信息"
            />
          </div>

          <div className="flex justify-end gap-4 pt-4">
            <button
              type="button"
              onClick={() => router.push('/admin/products')}
              className="px-6 py-3 rounded-lg transition-colors cursor-pointer"
              style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}
            >
              取消
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-6 py-3 rounded-lg font-medium transition-all duration-300 cursor-pointer"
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
              {isSubmitting ? '添加中...' : '添加产品'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
