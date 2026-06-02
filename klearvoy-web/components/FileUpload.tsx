'use client';

import React, { useState, useRef, useCallback, forwardRef, useImperativeHandle, useEffect } from 'react';
import Image from 'next/image';
import { apiClient } from '@/lib/api';

interface FileItem {
  id?: number;
  file?: File;
  preview?: string;
  progress: number;
  status: 'pending' | 'uploading' | 'success' | 'error';
  url?: string;
  fileName?: string;
  error?: string;
}

interface FileUploadProps {
  businessType: string;
  businessId?: string;
  accept?: string;
  maxSize?: number;
  maxFiles?: number;
  autoUpload?: boolean;
  onUploadSuccess?: (files: any[]) => void;
  onUploadError?: (error: string) => void;
}

export interface FileUploadRef {
  uploadFiles: () => Promise<any[]>;
}

const FileUpload = forwardRef<FileUploadRef, FileUploadProps>(({
  businessType,
  businessId,
  accept = 'image/*,video/*,.pdf,.doc,.docx',
  maxSize = 10 * 1024 * 1024,
  maxFiles = 10,
  autoUpload = true,
  onUploadSuccess,
  onUploadError,
}, ref) => {
  const [files, setFiles] = useState<FileItem[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useImperativeHandle(ref, () => ({
    uploadFiles: async () => {
      const pendingFiles = files.filter(f => f.status === 'pending' && f.file);
      const results: any[] = [];

      for (const fileItem of pendingFiles) {
        const result = await uploadFile(fileItem);
        if (result) {
          results.push(result);
        }
      }

      return results;
    }
  }));

  // 组件卸载时清理所有 Blob URL，防止内存泄漏
  useEffect(() => {
    return () => {
      setFiles(prev => {
        prev.forEach(f => {
          if (f.preview) URL.revokeObjectURL(f.preview);
        });
        return prev;
      });
    };
  }, []);

  const validateFile = (file: File): string | null => {
    const acceptedTypes = accept.split(',').map(t => t.trim());
    const fileExtension = '.' + file.name.split('.').pop()?.toLowerCase();
    const fileMimeType = file.type.toLowerCase();

    let isValidType = false;
    for (const type of acceptedTypes) {
      if (type === 'image/*' && fileMimeType.startsWith('image/')) {
        isValidType = true;
        break;
      }
      if (type === 'video/*' && fileMimeType.startsWith('video/')) {
        isValidType = true;
        break;
      }
      if (type === fileExtension || fileMimeType.includes(fileExtension.replace('.', ''))) {
        isValidType = true;
        break;
      }
    }

    if (!isValidType) {
      return `不支持的文件类型: ${fileExtension}`;
    }

    if (file.size > maxSize) {
      return `文件大小超过限制 (最大 ${maxSize / 1024 / 1024}MB)`;
    }

    return null;
  };

  const createPreview = (file: File): string => {
    if (file.type.startsWith('image/')) {
      return URL.createObjectURL(file);
    }
    return '';
  };

  const handleFiles = useCallback(async (selectedFiles: FileList | null) => {
    if (!selectedFiles) return;

    const newFiles: FileItem[] = [];

    for (let i = 0; i < selectedFiles.length; i++) {
      const file = selectedFiles[i];
      
      if (files.length + newFiles.length >= maxFiles) {
        onUploadError?.(`最多只能上传 ${maxFiles} 个文件`);
        break;
      }

      const error = validateFile(file);
      if (error) {
        onUploadError?.(error);
        continue;
      }

      const fileItem: FileItem = {
        file,
        preview: createPreview(file),
        progress: 0,
        status: 'pending',
        fileName: file.name,
      };

      newFiles.push(fileItem);
    }

    setFiles(prev => [...prev, ...newFiles]);

    if (autoUpload) {
      for (const fileItem of newFiles) {
        await uploadFile(fileItem);
      }
    }
  }, [files.length, maxFiles, autoUpload, onUploadError]);

  const uploadFile = async (fileItem: FileItem) => {
    if (!fileItem.file) return null;

    console.log('开始上传文件:', fileItem.file.name);
    setFiles(prev => prev.map(f => 
      f.fileName === fileItem.fileName ? { ...f, status: 'uploading' as const } : f
    ));

    try {
      const result = await apiClient.uploadFile(
        fileItem.file,
        businessType,
        businessId,
        (progress: number) => {
          console.log('上传进度:', progress + '%');
          setFiles(prev => prev.map(f =>
            f.fileName === fileItem.fileName ? { ...f, progress } : f
          ));
        }
      );

      console.log('文件上传成功:', result);
      setFiles(prev => prev.map(f =>
        f.fileName === fileItem.fileName
          ? { ...f, status: 'success' as const, url: result.fileUrl, id: result.id }
          : f
      ));

      const successfulFiles = files
        .filter(f => f.status === 'success')
        .map(f => ({ url: f.url, id: f.id }));
      successfulFiles.push({ url: result.fileUrl, id: result.id });
      onUploadSuccess?.(successfulFiles);

      return result;

    } catch (error: any) {
      console.error('文件上传失败:', error);
      const errorMessage = error.message || '上传失败，请检查网络连接';
      setFiles(prev => prev.map(f =>
        f.fileName === fileItem.fileName
          ? { ...f, status: 'error' as const, error: errorMessage }
          : f
      ));
      onUploadError?.(errorMessage);
      return null;
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    handleFiles(e.dataTransfer.files);
  };

  const handleClick = () => {
    fileInputRef.current?.click();
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    handleFiles(e.target.files);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleRemove = async (fileName: string, fileId?: number) => {
    if (fileId) {
      try {
        await apiClient.deleteFile(fileId);
      } catch (error) {
        console.error('Failed to delete file from server:', error);
      }
    }

    setFiles(prev => {
      const removed = prev.find(f => f.fileName === fileName);
      if (removed?.preview) {
        URL.revokeObjectURL(removed.preview);
      }
      return prev.filter(f => f.fileName !== fileName);
    });
  };

  const handleRetry = (fileItem: FileItem) => {
    uploadFile(fileItem);
  };

  return (
    <div className="w-full">
      <div
        className="border-2 border-dashed rounded-lg p-8 text-center cursor-pointer transition-all"
        style={{
          borderColor: isDragging ? 'rgba(6,214,240,0.5)' : 'var(--admin-border)',
          background: isDragging ? 'rgba(6,214,240,0.05)' : 'transparent',
        }}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={handleClick}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept={accept}
          multiple
          onChange={handleFileInputChange}
          className="hidden"
        />
        
        <div className="flex flex-col items-center gap-3">
          <div
            className="w-12 h-12 rounded-full flex items-center justify-center"
            style={{ background: isDragging ? 'rgba(6,214,240,0.15)' : 'var(--admin-bg-hover)' }}
          >
            <svg
              className="w-6 h-6"
              style={{ color: isDragging ? 'var(--admin-cyan)' : 'var(--admin-text-muted)' }}
              fill="none" 
              stroke="currentColor" 
              viewBox="0 0 24 24"
            >
              <path 
                strokeLinecap="round" 
                strokeLinejoin="round" 
                strokeWidth={2} 
                d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" 
              />
            </svg>
          </div>
          
          <div>
            <p className="text-base font-medium" style={{ color: 'var(--admin-text-secondary)' }}>
              拖拽文件到此处，或 <span style={{ color: 'var(--admin-cyan)' }}>点击上传</span>
            </p>
            <p className="text-sm mt-1" style={{ color: 'var(--admin-text-muted)' }}>
              支持图片、视频、PDF、Word文档，单个文件最大 {maxSize / 1024 / 1024}MB
            </p>
          </div>
        </div>
      </div>

      {files.length > 0 && (
        <div className="mt-4 grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {files.map((file, index) => (
            <div
              key={file.fileName || index}
              className="relative group rounded-lg overflow-hidden transition-shadow"
              style={{
                background: 'var(--admin-bg-card)',
                border: '1px solid var(--admin-border)',
              }}
            >
              {file.preview ? (
                <div className="aspect-square relative">
                  <Image
                    src={file.preview}
                    alt={file.fileName || 'Preview'}
                    fill
                    className="object-cover"
                    loading="lazy"
                  />
                  {file.status === 'uploading' && (
                    <div className="absolute inset-0 bg-black bg-opacity-50 flex items-center justify-center">
                      <div className="text-center text-white">
                        <div className="w-12 h-12 mx-auto mb-2 relative">
                          <svg className="w-12 h-12 transform -rotate-90">
                            <circle
                              cx="24"
                              cy="24"
                              r="20"
                              stroke="currentColor"
                              strokeWidth="4"
                              fill="none"
                              style={{ color: 'var(--admin-text-muted)' }}
                            />
                            <circle
                              cx="24"
                              cy="24"
                              r="20"
                              stroke="currentColor"
                              strokeWidth="4"
                              fill="none"
                              style={{ color: 'var(--admin-cyan)' }}
                              strokeDasharray={`${file.progress * 1.26} 126`}
                            />
                          </svg>
                          <span className="absolute inset-0 flex items-center justify-center text-xs font-medium">
                            {file.progress}%
                          </span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div
                  className="aspect-square flex items-center justify-center"
                  style={{ background: 'var(--admin-bg-hover)' }}
                >
                  <svg className="w-12 h-12" style={{ color: 'var(--admin-text-muted)' }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                  </svg>
                </div>
              )}

              <div className="p-2">
                <p className="text-xs truncate" style={{ color: 'var(--admin-text-secondary)' }} title={file.fileName}>
                  {file.fileName}
                </p>
                {file.status === 'pending' && (
                  <p className="text-xs mt-1" style={{ color: 'var(--admin-cyan)' }}>已选择</p>
                )}
                {file.status === 'success' && (
                  <p className="text-xs mt-1" style={{ color: 'var(--admin-emerald)' }}>上传成功</p>
                )}
                {file.status === 'error' && (
                  <p className="text-xs mt-1" style={{ color: '#fca5a5' }} title={file.error}>
                    {file.error || '上传失败'}
                  </p>
                )}
              </div>

              <div className="absolute top-2 right-2 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                {file.status === 'error' && (
                  <button
                    onClick={() => handleRetry(file)}
                    className="p-1 text-white rounded-full transition-colors"
                    style={{ background: 'rgba(6,214,240,0.8)' }}
                    onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--admin-cyan)'; }}
                    onMouseLeave={(e) => { e.currentTarget.style.background = 'rgba(6,214,240,0.8)'; }}
                    title="重试"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                    </svg>
                  </button>
                )}
                <button
                  onClick={() => handleRemove(file.fileName!, file.id)}
                  className="p-1 bg-red-500 text-white rounded-full hover:bg-red-600 transition-colors"
                  title="删除"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>

              {file.status === 'success' && file.url && (
                <a
                  href={file.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="absolute bottom-2 left-2 right-2 py-1 text-white text-xs text-center rounded transition-colors"
                  style={{ background: 'rgba(6,214,240,0.8)' }}
                  onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--admin-cyan)'; }}
                  onMouseLeave={(e) => { e.currentTarget.style.background = 'rgba(6,214,240,0.8)'; }}
                >
                  查看文件
                </a>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
});

FileUpload.displayName = 'FileUpload';

export default FileUpload;
