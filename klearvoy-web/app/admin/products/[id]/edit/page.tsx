'use client';

import { useState, useEffect } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { apiClient, ProductResponse, ProductUpdateRequest } from '@/lib/api';
import FileUpload from '@/components/FileUpload';

export default function AdminEditProduct() {
  const router = useRouter();
  const params = useParams();
  const productId = params.id as string;
  
  const [product, setProduct] = useState<ProductResponse | null>(null);
  const [formData, setFormData] = useState<ProductUpdateRequest>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [uploadedImageUrl, setUploadedImageUrl] = useState<string>('');

  useEffect(() => {
    fetchProduct();
  }, [productId]);

  const fetchProduct = async () => {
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
    } catch (error) {
      setErrors({ general: '获取产品信息失败' });
    } finally {
      setLoading(false);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: name === 'seriesId' ? parseInt(value) : value,
    }));
    if (errors[name]) {
      setErrors(prev => ({ ...prev, [name]: '' }));
    }
  };

  const handleUploadSuccess = (files: any[]) => {
    if (files.length > 0) {
      const fileUrl = files[0].fileUrl || files[0].url;
      setUploadedImageUrl(fileUrl);
      setFormData(prev => ({
        ...prev,
        imagePath: fileUrl,
      }));
    }
  };

  const handleUploadError = (error: string) => {
    setErrors(prev => ({ ...prev, image: error }));
  };

  const validateForm = () => {
    const newErrors: Record<string, string> = {};
    if (!formData.companyCode?.trim()) newErrors.companyCode = '请输入产品编码';
    if (!formData.nameCn?.trim()) newErrors.nameCn = '请输入中文名称';
    if (!formData.nameEn?.trim()) newErrors.nameEn = '请输入英文名称';
    if (!formData.installationMethod?.trim()) newErrors.installationMethod = '请输入安装方式';
    if (!formData.material?.trim()) newErrors.material = '请输入材质';
    if (!formData.subtype?.trim()) newErrors.subtype = '请输入子类型';
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateForm()) return;

    setIsSubmitting(true);
    try {
      const response = await apiClient.updateProduct(parseInt(productId), formData);
      if (response.success) {
        router.push('/admin/products');
      }
    } catch (error) {
      setErrors({ general: error instanceof Error ? error.message : '更新产品失败' });
    } finally {
      setIsSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
      </div>
    );
  }

  if (!product) {
    return (
      <div className="text-center py-12">
        <p className="text-gray-600">产品不存在</p>
        <button
          onClick={() => router.push('/admin/products')}
          className="mt-4 text-accent hover:underline"
        >
          返回列表
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-heading font-bold text-primary">编辑产品</h1>
          <p className="text-secondary mt-1">修改产品信息</p>
        </div>
        <button
          onClick={() => router.push('/admin/products')}
          className="inline-flex items-center gap-2 text-gray-600 hover:text-gray-900 transition-colors"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
          </svg>
          返回列表
        </button>
      </div>

      <div className="bg-white rounded-xl p-6 shadow-sm">
        {errors.general && (
          <div className="bg-red-50 border border-red-200 text-red-800 p-4 rounded-lg mb-6">
            {errors.general}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-gray-700 mb-2">
                产品图片
              </label>
              <FileUpload
                businessType="products"
                businessId={productId}
                accept="image/*"
                maxSize={10 * 1024 * 1024}
                maxFiles={5}
                onUploadSuccess={handleUploadSuccess}
                onUploadError={handleUploadError}
              />
              {errors.image && <p className="mt-1 text-sm text-red-500">{errors.image}</p>}
              {uploadedImageUrl && (
                <div className="mt-4">
                  <p className="text-sm text-gray-600 mb-2">已上传的图片：</p>
                  <div className="flex items-center gap-4">
                    <img
                      src={uploadedImageUrl}
                      alt="产品图片预览"
                      className="w-24 h-24 object-cover rounded-lg border border-gray-200"
                    />
                    <span className="text-sm text-gray-600">点击上传区域可继续添加</span>
                  </div>
                </div>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                产品编码 <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                name="companyCode"
                value={formData.companyCode || ''}
                onChange={handleChange}
                className={`w-full px-4 py-3 border rounded-lg focus:outline-none focus:ring-2 focus:ring-accent ${
                  errors.companyCode ? 'border-red-500' : 'border-gray-200'
                }`}
                placeholder="请输入产品编码"
              />
              {errors.companyCode && <p className="mt-1 text-sm text-red-500">{errors.companyCode}</p>}
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                中文名称 <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                name="nameCn"
                value={formData.nameCn || ''}
                onChange={handleChange}
                className={`w-full px-4 py-3 border rounded-lg focus:outline-none focus:ring-2 focus:ring-accent ${
                  errors.nameCn ? 'border-red-500' : 'border-gray-200'
                }`}
                placeholder="请输入中文名称"
              />
              {errors.nameCn && <p className="mt-1 text-sm text-red-500">{errors.nameCn}</p>}
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                英文名称 <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                name="nameEn"
                value={formData.nameEn || ''}
                onChange={handleChange}
                className={`w-full px-4 py-3 border rounded-lg focus:outline-none focus:ring-2 focus:ring-accent ${
                  errors.nameEn ? 'border-red-500' : 'border-gray-200'
                }`}
                placeholder="请输入英文名称"
              />
              {errors.nameEn && <p className="mt-1 text-sm text-red-500">{errors.nameEn}</p>}
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                安装方式 <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                name="installationMethod"
                value={formData.installationMethod || ''}
                onChange={handleChange}
                className={`w-full px-4 py-3 border rounded-lg focus:outline-none focus:ring-2 focus:ring-accent ${
                  errors.installationMethod ? 'border-red-500' : 'border-gray-200'
                }`}
                placeholder="请输入安装方式"
              />
              {errors.installationMethod && <p className="mt-1 text-sm text-red-500">{errors.installationMethod}</p>}
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                材质 <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                name="material"
                value={formData.material || ''}
                onChange={handleChange}
                className={`w-full px-4 py-3 border rounded-lg focus:outline-none focus:ring-2 focus:ring-accent ${
                  errors.material ? 'border-red-500' : 'border-gray-200'
                }`}
                placeholder="请输入材质"
              />
              {errors.material && <p className="mt-1 text-sm text-red-500">{errors.material}</p>}
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                系列 ID
              </label>
              <input
                type="number"
                name="seriesId"
                value={formData.seriesId || ''}
                onChange={handleChange}
                className="w-full px-4 py-3 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-accent"
                placeholder="请输入系列ID"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                子类型 <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                name="subtype"
                value={formData.subtype || ''}
                onChange={handleChange}
                className={`w-full px-4 py-3 border rounded-lg focus:outline-none focus:ring-2 focus:ring-accent ${
                  errors.subtype ? 'border-red-500' : 'border-gray-200'
                }`}
                placeholder="请输入子类型"
              />
              {errors.subtype && <p className="mt-1 text-sm text-red-500">{errors.subtype}</p>}
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                状态
              </label>
              <select
                name="status"
                value={formData.status || 'ACTIVE'}
                onChange={handleChange}
                className="w-full px-4 py-3 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-accent"
              >
                <option value="ACTIVE">正常</option>
                <option value="INACTIVE">停用</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              备注
            </label>
            <textarea
              name="remark"
              value={formData.remark || ''}
              onChange={handleChange}
              rows={4}
              className="w-full px-4 py-3 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-accent"
              placeholder="请输入备注信息"
            />
          </div>

          <div className="flex justify-end gap-4 pt-4">
            <button
              type="button"
              onClick={() => router.push('/admin/products')}
              className="px-6 py-3 text-gray-600 hover:bg-gray-100 rounded-lg transition-colors"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className={`px-6 py-3 rounded-lg font-medium transition-colors ${
                isSubmitting
                  ? 'bg-gray-400 text-white cursor-not-allowed'
                  : 'bg-accent text-white hover:bg-accent-dark'
              }`}
            >
              {isSubmitting ? '更新中...' : '更新产品'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
