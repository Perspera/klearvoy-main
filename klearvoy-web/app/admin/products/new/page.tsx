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
    status: 'ACTIVE',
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
  const [uploadedImageUrl, setUploadedImageUrl] = useState<string>('');
  const [uploadedFiles, setUploadedFiles] = useState<any[]>([]);
  const [isCheckingCode, setIsCheckingCode] = useState(false);
  const [codeCheckDebounce, setCodeCheckDebounce] = useState<NodeJS.Timeout | null>(null);
  const [seriesOptions, setSeriesOptions] = useState<SeriesOption[]>([]);
  const [materials, setMaterials] = useState<{ code: string; name: string }[]>([]);
  const [installationMethods, setInstallationMethods] = useState<{ code: string; name: string }[]>([]);

  useEffect(() => {
    fetchSeries();
    fetchMaterials();
    fetchInstallationMethods();
    
    // 组件卸载时清除 timeout
    return () => {
      if (codeCheckDebounce) {
        clearTimeout(codeCheckDebounce);
      }
    };
  }, [codeCheckDebounce]);

  const fetchSeries = async () => {
    try {
      const response = await apiClient.getSeries();
      if (response.success && response.data) {
        setSeriesOptions(response.data as SeriesOption[]);
        if (response.data.length > 0) {
          setFormData(prev => ({ ...prev, seriesId: response.data[0].id }));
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

  const checkCompanyCode = async (code: string) => {
    if (!code.trim()) {
      return;
    }

    setIsCheckingCode(true);
    try {
      const response = await apiClient.checkCompanyCodeExists(code);
      if (response.success && response.data) {
        setErrors(prev => ({ ...prev, companyCode: '产品编码已存在' }));
      } else {
        setErrors(prev => {
          const newErrors = { ...prev };
          delete newErrors.companyCode;
          return newErrors;
        });
      }
    } catch (error) {
      console.error('检查产品编码失败:', error);
    } finally {
      setIsCheckingCode(false);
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

    // 产品编码改变时进行验证
    if (name === 'companyCode') {
      if (codeCheckDebounce) {
        clearTimeout(codeCheckDebounce);
      }
      if (value.trim()) {
        const timeout = setTimeout(() => {
          checkCompanyCode(value);
        }, 500);
        setCodeCheckDebounce(timeout);
      }
    }
  };

  const handleUploadSuccess = (files: any[]) => {
    if (files.length > 0) {
      const fileUrl = files[0].fileUrl || files[0].url;
      setUploadedImageUrl(fileUrl);
      setUploadedFiles(files);
      setFormData(prev => ({
        ...prev,
        imagePath: fileUrl,
      }));
    }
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
    setUploadedImageUrl('');
  };

  const handleUploadError = (error: string) => {
    setErrors(prev => ({ ...prev, image: error }));
  };

  const validateForm = () => {
    const newErrors: Record<string, string> = {};
    if (!formData.companyCode.trim()) newErrors.companyCode = '请输入产品编码';
    if (!formData.nameCn.trim()) newErrors.nameCn = '请输入中文名称';
    if (!formData.nameEn.trim()) newErrors.nameEn = '请输入英文名称';
    if (!formData.installationMethod.trim()) newErrors.installationMethod = '请选择安装方式';
    if (!formData.material.trim()) newErrors.material = '请选择材质';
    if (!formData.subtype.trim()) newErrors.subtype = '请输入子类型';
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateForm()) return;

    // 再次验证产品编码
    if (formData.companyCode.trim()) {
      setIsCheckingCode(true);
      try {
        const response = await apiClient.checkCompanyCodeExists(formData.companyCode);
        if (response.success && response.data) {
          setErrors(prev => ({ ...prev, companyCode: '产品编码已存在' }));
          setIsCheckingCode(false);
          return;
        }
      } catch (error) {
        console.error('检查产品编码失败:', error);
      } finally {
        setIsCheckingCode(false);
      }
    }

    setIsSubmitting(true);
    try {
      let finalFormData = { ...formData };
      let currentUploadedFiles: any[] = [];

      // 先上传文件
      if (fileUploadRef.current) {
        currentUploadedFiles = await fileUploadRef.current.uploadFiles();
        if (currentUploadedFiles.length > 0) {
          const fileUrl = currentUploadedFiles[0].fileUrl || currentUploadedFiles[0].url;
          setUploadedImageUrl(fileUrl);
          setUploadedFiles(currentUploadedFiles);
          finalFormData.imagePath = fileUrl;
        }
      }

      // 然后创建产品
      const response = await apiClient.createProduct(finalFormData);
      if (response.success) {
        router.push('/admin/products');
      }
    } catch (error) {
      // 产品创建失败时，清理已上传的文件
      await cleanUpUploadedFiles();
      setErrors({ general: error instanceof Error ? error.message : '添加产品失败' });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-heading font-bold text-primary">添加产品</h1>
          <p className="text-secondary mt-1">创建新的产品信息</p>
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
              <div className="relative">
                <input
                  type="text"
                  name="companyCode"
                  value={formData.companyCode}
                  onChange={handleChange}
                  className={`w-full px-4 py-3 border rounded-lg focus:outline-none focus:ring-2 focus:ring-accent ${
                    errors.companyCode ? 'border-red-500' : 'border-gray-200'
                  }`}
                  placeholder="请输入产品编码"
                  disabled={isSubmitting}
                />
                {isCheckingCode && (
                  <div className="absolute right-3 top-1/2 -translate-y-1/2">
                    <div className="w-5 h-5 border-2 border-gray-300 border-t-accent rounded-full animate-spin"></div>
                  </div>
                )}
              </div>
              {errors.companyCode && <p className="mt-1 text-sm text-red-500">{errors.companyCode}</p>}
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                中文名称 <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                name="nameCn"
                value={formData.nameCn}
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
                value={formData.nameEn}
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
              <select
                name="installationMethod"
                value={formData.installationMethod}
                onChange={handleChange}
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
              {errors.installationMethod && <p className="mt-1 text-sm text-red-500">{errors.installationMethod}</p>}
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                材质 <span className="text-red-500">*</span>
              </label>
              <select
                name="material"
                value={formData.material}
                onChange={handleChange}
                className={`w-full px-4 py-3 border rounded-lg focus:outline-none focus:ring-2 focus:ring-accent ${
                  errors.material ? 'border-red-500' : 'border-gray-200'
                }`}
              >
                <option value="">请选择材质</option>
                {materials.map((material) => (
                  <option key={material.code} value={material.code}>
                    {material.name} ({material.code})
                  </option>
                ))}
              </select>
              {errors.material && <p className="mt-1 text-sm text-red-500">{errors.material}</p>}
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                产品系列 <span className="text-red-500">*</span>
              </label>
              <select
                name="seriesId"
                value={formData.seriesId}
                onChange={handleChange}
                className="w-full px-4 py-3 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-accent"
              >
                <option value="">请选择产品系列</option>
                {seriesOptions.map((series) => (
                  <option key={series.id} value={series.id}>
                    {series.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                子类型 <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                name="subtype"
                value={formData.subtype}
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
                value={formData.status}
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
              value={formData.remark}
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
              {isSubmitting ? '添加中...' : '添加产品'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
