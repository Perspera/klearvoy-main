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
  const fileUploadRef = useRef<FileUploadRef>(null);

  const [product, setProduct] = useState<ProductResponse | null>(null);
  const [formData, setFormData] = useState<ProductUpdateRequest>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [uploadedImageUrl, setUploadedImageUrl] = useState<string>('');
  const [uploadedFiles, setUploadedFiles] = useState<UploadedFileInfo[]>([]);

  // 下拉选项数据
  const [seriesOptions, setSeriesOptions] = useState<SeriesOption[]>([]);
  const [materials, setMaterials] = useState<DictOption[]>([]);
  const [installationMethods, setInstallationMethods] = useState<DictOption[]>([]);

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
      const response = await apiClient.getProductById(parseInt(productId));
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
        if (response.data.imagePath) {
          setUploadedImageUrl(response.data.imagePath);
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
      const fileUrl = files[0].fileUrl || files[0].url || '';
      setUploadedImageUrl(fileUrl);
      setUploadedFiles(files);
      setFormData((prev) => ({
        ...prev,
        imagePath: fileUrl,
      }));
    }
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
          const fileUrl = currentUploadedFiles[0].fileUrl || currentUploadedFiles[0].url || '';
          setUploadedImageUrl(fileUrl);
          setUploadedFiles(currentUploadedFiles);
          finalFormData.imagePath = fileUrl;
        }
      }

      const response = await apiClient.updateProduct(parseInt(productId), finalFormData);
      if (response.success) {
        router.push('/admin/products');
      }
    } catch (err) {
      // 更新失败时清理已上传的文件
      await cleanUpUploadedFiles();
      setErrors({ general: err instanceof Error ? err.message : '更新产品失败' });
    } finally {
      setIsSubmitting(false);
    }
  };

  // ====== 加载状态 ======
  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4" />
          <p className="text-secondary">加载产品信息...</p>
        </div>
      </div>
    );
  }

  // ====== 产品不存在 ======
  if (!product) {
    return (
      <div className="text-center py-20">
        <svg
          className="w-16 h-16 text-gray-300 mx-auto mb-4"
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
        <h3 className="text-lg font-medium text-gray-700 mb-2">产品不存在</h3>
        <p className="text-gray-500 mb-6">该产品可能已被删除或链接无效</p>
        <button
          onClick={() => router.push('/admin/products')}
          className="inline-flex items-center gap-2 bg-accent text-white px-6 py-3 rounded-full hover:bg-accent-dark transition-colors cursor-pointer"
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
          <h1 className="text-3xl font-heading font-bold text-primary">编辑产品</h1>
          <p className="text-secondary mt-1">
            修改产品信息 · 编码: {product.companyCode}
          </p>
        </div>
        <button
          onClick={() => router.push('/admin/products')}
          className="inline-flex items-center gap-2 text-gray-600 hover:text-gray-900 transition-colors cursor-pointer"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
          </svg>
          返回列表
        </button>
      </div>

      {/* 表单 */}
      <div className="bg-white rounded-xl p-6 shadow-sm">
        {errors.general && (
          <div className="bg-red-50 border border-red-200 text-red-800 p-4 rounded-lg mb-6">
            {errors.general}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* 产品图片 */}
            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-gray-700 mb-2">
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
                <p className="mt-1 text-sm text-red-500">{errors.image}</p>
              )}
              {uploadedImageUrl && (
                <div className="mt-4">
                  <p className="text-sm text-gray-600 mb-2">
                    当前图片{uploadedImageUrl !== product.imagePath ? '（新上传）' : ''}：
                  </p>
                  <div className="flex items-center gap-4">
                    <div className="relative w-24 h-24 rounded-lg border border-gray-200 overflow-hidden">
                      <Image
                        src={uploadedImageUrl}
                        alt="产品图片预览"
                        fill
                        className="object-cover"
                        unoptimized={uploadedImageUrl.startsWith('http')}
                        loading="lazy"
                      />
                    </div>
                    <span className="text-sm text-gray-400">
                      点击上传区域可替换为新图片
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* 产品编码 */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                产品编码 <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                name="companyCode"
                value={formData.companyCode || ''}
                onChange={handleChange}
                disabled={isSubmitting}
                className={`w-full px-4 py-3 border rounded-lg focus:outline-none focus:ring-2 focus:ring-accent ${
                  errors.companyCode ? 'border-red-500' : 'border-gray-200'
                } ${isSubmitting ? 'bg-gray-50 text-gray-500' : ''}`}
                placeholder="请输入产品编码"
              />
              {errors.companyCode && (
                <p className="mt-1 text-sm text-red-500">{errors.companyCode}</p>
              )}
            </div>

            {/* 中文名称 */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                中文名称 <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                name="nameCn"
                value={formData.nameCn || ''}
                onChange={handleChange}
                disabled={isSubmitting}
                className={`w-full px-4 py-3 border rounded-lg focus:outline-none focus:ring-2 focus:ring-accent ${
                  errors.nameCn ? 'border-red-500' : 'border-gray-200'
                }`}
                placeholder="请输入中文名称"
              />
              {errors.nameCn && (
                <p className="mt-1 text-sm text-red-500">{errors.nameCn}</p>
              )}
            </div>

            {/* 英文名称 */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                英文名称 <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                name="nameEn"
                value={formData.nameEn || ''}
                onChange={handleChange}
                disabled={isSubmitting}
                className={`w-full px-4 py-3 border rounded-lg focus:outline-none focus:ring-2 focus:ring-accent ${
                  errors.nameEn ? 'border-red-500' : 'border-gray-200'
                }`}
                placeholder="请输入英文名称"
              />
              {errors.nameEn && (
                <p className="mt-1 text-sm text-red-500">{errors.nameEn}</p>
              )}
            </div>

            {/* 安装方式 - 下拉选择 */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                安装方式 <span className="text-red-500">*</span>
              </label>
              <select
                name="installationMethod"
                value={formData.installationMethod || ''}
                onChange={handleChange}
                disabled={isSubmitting}
                className={`w-full px-4 py-3 border rounded-lg focus:outline-none focus:ring-2 focus:ring-accent ${
                  errors.installationMethod ? 'border-red-500' : 'border-gray-200'
                }`}
              >
                <option value="">请选择安装方式</option>
                {installationMethods.map((method) => (
                  <option key={method.code} value={method.code}>
                    {method.name} ({method.code})
                  </option>
                ))}
              </select>
              {errors.installationMethod && (
                <p className="mt-1 text-sm text-red-500">{errors.installationMethod}</p>
              )}
            </div>

            {/* 材质 - 下拉选择 */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                材质 <span className="text-red-500">*</span>
              </label>
              <select
                name="material"
                value={formData.material || ''}
                onChange={handleChange}
                disabled={isSubmitting}
                className={`w-full px-4 py-3 border rounded-lg focus:outline-none focus:ring-2 focus:ring-accent ${
                  errors.material ? 'border-red-500' : 'border-gray-200'
                }`}
              >
                <option value="">请选择材质</option>
                {materials.map((mat) => (
                  <option key={mat.code} value={mat.code}>
                    {mat.name} ({mat.code})
                  </option>
                ))}
              </select>
              {errors.material && (
                <p className="mt-1 text-sm text-red-500">{errors.material}</p>
              )}
            </div>

            {/* 产品系列 - 下拉选择 */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                产品系列 <span className="text-red-500">*</span>
              </label>
              <select
                name="seriesId"
                value={formData.seriesId || ''}
                onChange={handleChange}
                disabled={isSubmitting}
                className={`w-full px-4 py-3 border rounded-lg focus:outline-none focus:ring-2 focus:ring-accent ${
                  errors.seriesId ? 'border-red-500' : 'border-gray-200'
                }`}
              >
                <option value="">请选择产品系列</option>
                {seriesOptions.map((series) => (
                  <option key={series.id} value={series.id}>
                    {series.name}
                  </option>
                ))}
              </select>
              {errors.seriesId && (
                <p className="mt-1 text-sm text-red-500">{errors.seriesId}</p>
              )}
            </div>

            {/* 子类型 */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                子类型 <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                name="subtype"
                value={formData.subtype || ''}
                onChange={handleChange}
                disabled={isSubmitting}
                className={`w-full px-4 py-3 border rounded-lg focus:outline-none focus:ring-2 focus:ring-accent ${
                  errors.subtype ? 'border-red-500' : 'border-gray-200'
                }`}
                placeholder="如：1条形、2条形、Gola C型"
              />
              {errors.subtype && (
                <p className="mt-1 text-sm text-red-500">{errors.subtype}</p>
              )}
            </div>

            {/* 状态 */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                状态
              </label>
              <select
                name="status"
                value={formData.status || '正常'}
                onChange={handleChange}
                disabled={isSubmitting}
                className="w-full px-4 py-3 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-accent"
              >
                <option value="正常">正常</option>
                <option value="测试中">测试中</option>
                <option value="停产">停产</option>
              </select>
            </div>
          </div>

          {/* 备注 */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              备注
            </label>
            <textarea
              name="remark"
              value={formData.remark || ''}
              onChange={handleChange}
              rows={4}
              disabled={isSubmitting}
              className="w-full px-4 py-3 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-accent"
              placeholder="如：工厂推荐新品、样品测试中、客户定制款"
            />
          </div>

          {/* 操作按钮 */}
          <div className="flex justify-end gap-4 pt-4 border-t border-gray-100">
            <button
              type="button"
              onClick={() => router.push('/admin/products')}
              disabled={isSubmitting}
              className="px-6 py-3 text-gray-600 hover:bg-gray-100 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className={`px-8 py-3 rounded-lg font-medium transition-colors cursor-pointer ${
                isSubmitting
                  ? 'bg-gray-400 text-white cursor-not-allowed'
                  : 'bg-accent text-white hover:bg-accent-dark'
              }`}
            >
              {isSubmitting ? (
                <span className="flex items-center gap-2">
                  <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white" />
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
