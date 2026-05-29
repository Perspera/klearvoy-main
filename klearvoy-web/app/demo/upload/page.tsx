'use client';

import React, { useState } from 'react';
import FileUpload from '@/components/FileUpload';
import { FileResponse } from '@/lib/api';

export default function FileUploadDemo() {
  const [uploadedFiles, setUploadedFiles] = useState<FileResponse[]>([]);
  const [error, setError] = useState<string>('');

  const handleUploadSuccess = (files: any[]) => {
    setUploadedFiles(prev => [...prev, ...files]);
    setError('');
  };

  const handleUploadError = (errorMsg: string) => {
    setError(errorMsg);
  };

  return (
    <div className="min-h-screen bg-gray-50 py-12 px-4">
      <div className="max-w-4xl mx-auto">
        <div className="bg-white rounded-xl shadow-lg p-8">
          <h1 className="text-3xl font-bold text-gray-800 mb-2">
            文件上传组件演示
          </h1>
          <p className="text-gray-600 mb-8">
            演示基于预签名URL的文件上传功能，支持拖拽上传、进度显示、预览和删除
          </p>

          {error && (
            <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-lg">
              <p className="text-red-600 text-sm">{error}</p>
            </div>
          )}

          <div className="mb-8">
            <h2 className="text-xl font-semibold text-gray-700 mb-4">
              产品图片上传
            </h2>
            <FileUpload
              businessType="products"
              businessId="demo-product-001"
              accept="image/*"
              maxSize={10 * 1024 * 1024}
              maxFiles={5}
              onUploadSuccess={handleUploadSuccess}
              onUploadError={handleUploadError}
            />
          </div>

          <div className="mb-8">
            <h2 className="text-xl font-semibold text-gray-700 mb-4">
              产品视频上传
            </h2>
            <FileUpload
              businessType="videos"
              accept="video/*"
              maxSize={500 * 1024 * 1024}
              maxFiles={2}
              onUploadSuccess={handleUploadSuccess}
              onUploadError={handleUploadError}
            />
          </div>

          <div className="mb-8">
            <h2 className="text-xl font-semibold text-gray-700 mb-4">
              文档上传
            </h2>
            <FileUpload
              businessType="document"
              accept=".pdf,.doc,.docx,.xls,.xlsx"
              maxSize={50 * 1024 * 1024}
              maxFiles={10}
              onUploadSuccess={handleUploadSuccess}
              onUploadError={handleUploadError}
            />
          </div>

          {uploadedFiles.length > 0 && (
            <div className="mt-8 p-6 bg-green-50 rounded-lg border border-green-200">
              <h3 className="text-lg font-semibold text-green-800 mb-3">
                已上传的文件 ({uploadedFiles.length})
              </h3>
              <div className="space-y-2">
                {uploadedFiles.map((file, index) => (
                  <div key={file.id || index} className="flex items-center justify-between bg-white p-3 rounded-lg shadow-sm">
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-gray-700 truncate">
                        {file.originalName}
                      </p>
                      <p className="text-xs text-gray-500">
                        {(file.fileSize / 1024).toFixed(2)} KB | {file.fileType}
                      </p>
                    </div>
                    <a
                      href={file.fileUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="ml-3 px-3 py-1 bg-blue-500 text-white text-xs rounded hover:bg-blue-600 transition-colors"
                    >
                      访问
                    </a>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="mt-8 bg-white rounded-xl shadow-lg p-8">
          <h2 className="text-2xl font-bold text-gray-800 mb-4">
            使用说明
          </h2>
          
          <div className="space-y-4 text-gray-600">
            <div>
              <h3 className="font-semibold text-gray-700 mb-2">1. 组件属性</h3>
              <ul className="list-disc list-inside space-y-1 text-sm">
                <li><code className="bg-gray-100 px-1 rounded">businessType</code> - 业务类型（products/videos/document/avatar）</li>
                <li><code className="bg-gray-100 px-1 rounded">businessId</code> - 关联业务ID（可选）</li>
                <li><code className="bg-gray-100 px-1 rounded">accept</code> - 接受的文件类型</li>
                <li><code className="bg-gray-100 px-1 rounded">maxSize</code> - 单个文件最大大小（字节）</li>
                <li><code className="bg-gray-100 px-1 rounded">maxFiles</code> - 最大文件数量</li>
                <li><code className="bg-gray-100 px-1 rounded">onUploadSuccess</code> - 上传成功回调</li>
                <li><code className="bg-gray-100 px-1 rounded">onUploadError</code> - 上传失败回调</li>
              </ul>
            </div>

            <div>
              <h3 className="font-semibold text-gray-700 mb-2">2. 使用示例</h3>
              <pre className="bg-gray-800 text-gray-100 p-4 rounded-lg overflow-x-auto text-sm">
{`import FileUpload from '@/components/FileUpload';

<FileUpload
  businessType="products"
  businessId="product-123"
  accept="image/*"
  maxSize={10 * 1024 * 1024}
  maxFiles={5}
  onUploadSuccess={(files) => console.log('上传成功:', files)}
  onUploadError={(error) => console.error('上传失败:', error)}
/>`}
              </pre>
            </div>

            <div>
              <h3 className="font-semibold text-gray-700 mb-2">3. 文件大小限制</h3>
              <ul className="list-disc list-inside space-y-1 text-sm">
                <li>图片（products/avatar）: 最大 10MB</li>
                <li>视频（videos）: 最大 500MB</li>
                <li>文档（document）: 最大 50MB</li>
              </ul>
            </div>

            <div>
              <h3 className="font-semibold text-gray-700 mb-2">4. 支持的文件类型</h3>
              <ul className="list-disc list-inside space-y-1 text-sm">
                <li>图片: jpg, jpeg, png, gif, webp</li>
                <li>视频: mp4, avi, mov, wmv, flv</li>
                <li>文档: pdf, doc, docx, xls, xlsx, ppt, pptx, txt</li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
