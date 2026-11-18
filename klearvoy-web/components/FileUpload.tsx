'use client';

import React, { useState, useRef, useCallback, forwardRef, useImperativeHandle, useEffect, useId } from 'react';
import Image from 'next/image';
import { useTranslation } from 'react-i18next';
import { apiClient } from '@/lib/api';
import { CloudUpload, Document, Refresh, XMark } from '@/components/icons';

let _uidCounter = 0;
function nextUid() { return 'f' + (++_uidCounter); }

interface FileItem {
  uid: string;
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
  onUploadSuccess?: (files: UploadedFile[]) => void;
  onUploadError?: (error: string) => void;
  /** KV-29：本组件内删除成功后通知父级，避免父级图库仍提交已删除的地址。 */
  onUploadRemove?: (file: UploadedFile) => void;
}

/**
 * 上传成功后返回给调用方的文件条目。
 * 字段对齐后端 `/api/files` 的响应（本文件 push 的是 `{ url, id, fileUrl, originalName }`），
 * 调用方（ProductForm）只用到 `fileUrl` / `url`，其余保留可选以便逐步收窄。
 */
export interface UploadedFile {
  id?: number;
  url?: string;
  fileUrl?: string;
  originalName?: string;
}

export interface FileUploadRef {
  /**
   * 上传全部「待上传」文件。
   * 有文件失败时**不抛错**，而是把失败清单一起返回——调用方（ProductForm）据此阻断提交，
   * 避免"图片没传上去，产品却提示保存成功"。
   */
  uploadFiles: () => Promise<UploadFilesResult>;
  /**
   * KV-29：父级图库删除后同步本组件的本地条目（不再调用删文件接口 —— 父级已经删过了）。
   */
  dropFile: (url: string) => void;
}

export interface UploadFailure {
  fileName: string;
  message: string;
}

export interface UploadFilesResult {
  uploaded: UploadedFile[];
  failed: UploadFailure[];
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
  onUploadRemove,
}, ref) => {
  const { t } = useTranslation();
  const [files, setFiles] = useState<FileItem[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  // 已创建但尚未回收的 Blob URL 台账。卸载清理**必须**直接遍历它：
  // 旧写法在 cleanup 里调 `setFiles(prev => { ...revoke... })`，而卸载后 React 会丢弃这次更新、
  // 连 updater 都不会执行 —— 预览图 URL 整批泄漏。台账由 `createPreview` 写入、`handleRemove`
  // 与卸载清理同步删除，state 只负责渲染，不再兼任"资源登记表"。
  const previewsRef = useRef<string[]>([]);
  // 文件列表的同步镜像。`handleFiles` 需要「当前已有几张」来判断 maxFiles，
  // 而闭包读到的 `files` 是本次渲染的快照：连续两次选择/拖入时第二次会拿到旧值、
  // 越过上限。这里改为读 ref，并在 setFiles 后同步写入。
  const filesRef = useRef<FileItem[]>([]);
  const inputId = useId();

  // 组件卸载时清理所有 Blob URL，防止内存泄漏。
  // 从 ref 台账里读（而不是从 state）：卸载后 state 的 updater 不会执行，见 previewsRef 注释。
  useEffect(() => {
    const previews = previewsRef;
    return () => {
      for (const url of previews.current) URL.revokeObjectURL(url);
      previews.current = [];
    };
  }, []);

  const validateFile = useCallback((file: File): string | null => {
    const acceptedTypes = accept.split(',').map(t => t.trim().toLowerCase()).filter(Boolean);
    const fileExtension = '.' + (file.name.split('.').pop()?.toLowerCase() ?? '');
    const fileMimeType = file.type.toLowerCase();

    // ⚠️ **前端校验不是安全边界**：MIME/扩展名都由客户端自己报，改个文件名就能绕过。
    // 真正的类型判定必须由后端按文件内容（magic bytes）判定；这里只做"别让用户白传"的早失败。
    // 匹配口径收紧为**精确白名单**：
    // - `image/*` / `video/*` → 仅前缀匹配（`accept` 里允许的通配形式）；
    // - 以 `.` 开头 → 精确扩展名（不再用 `includes` 做子串匹配，那会把 `.pdf` 放行成 `x.pdf.exe` 之外的各种畸形名）；
    // - 其余 → 精确 MIME（例如 `application/pdf`）。
    const isValidType = acceptedTypes.some((type) => {
      if (type.endsWith('/*')) {
        const prefix = type.slice(0, type.indexOf('/') + 1);
        return fileMimeType.startsWith(prefix);
      }
      if (type.startsWith('.')) return type === fileExtension;
      return type === fileMimeType;
    });

    if (!isValidType) {
      return `${t('upload.invalidType')}: ${fileExtension}`;
    }

    if (file.size > maxSize) {
      return `${t('upload.fileTooLarge')} (${t('upload.supportedFormats')} ${maxSize / 1024 / 1024}MB)`;
    }

    return null;
  }, [accept, maxSize, t]);

  const createPreview = useCallback((file: File): string => {
    if (file.type.startsWith('image/')) {
      const url = URL.createObjectURL(file);
      previewsRef.current.push(url);
      return url;
    }
    return '';
  }, []);

  const uploadFile = useCallback(async (fileItem: FileItem) => {
    if (!fileItem.file) return null;

    setFiles(prev => prev.map(f =>
      f.uid === fileItem.uid ? { ...f, status: 'uploading' as const } : f
    ));

    try {
      const result = await apiClient.uploadFile(
        fileItem.file,
        businessType,
        businessId,
        (progress: number) => {
          // progress tracked via onProgress callback
          setFiles(prev => prev.map(f =>
            f.uid === fileItem.uid ? { ...f, progress } : f
          ));
        }
      );

      // upload success
      // 敏感文件没有公开地址（后端对 sensitive 返回 null）。本组件用于产品图，不存在敏感文件，
      // 这里把 null 收敛成 undefined——让"无可用地址"在下游表现为字段缺失，而不是一个坏值。
      const url = result.fileUrl ?? undefined;

      setFiles(prev => prev.map(f =>
        f.uid === fileItem.uid
          ? { ...f, status: 'success' as const, url, id: result.id }
          : f
      ));

      // ⚠️ 回调只报**本次上传成功的这一个文件**（append 语义由调用方负责）。
      // 旧写法用闭包里的 `files` 过滤已成功项再追加，有两个问题：① 闭包是旧的（上传前快照），
      // 连续上传时列表对不上；② 每次回调都重发整份累积列表，调用方再 append 一次就会重复。
      const uploaded: UploadedFile = { id: result.id, url, fileUrl: url, originalName: result.originalName };
      onUploadSuccess?.([uploaded]);

      return { id: result.id, url, fileUrl: url, originalName: result.originalName };

    } catch (error) {
      console.error('File upload failed:', error);
      const errorMessage = (error instanceof Error ? error.message : String(error)) || t('upload.uploadFailed');
      setFiles(prev => prev.map(f =>
        f.uid === fileItem.uid
          ? { ...f, status: 'error' as const, error: errorMessage }
          : f
      ));
      onUploadError?.(errorMessage);
      return null;
    }
  }, [businessType, businessId, onUploadSuccess, onUploadError, t]);

  useImperativeHandle(ref, () => ({
    uploadFiles: async () => {
      // 先取一份快照：`filesRef` 会在每次上传的 setState 重渲染后被 effect 覆盖，
      // 循环里再读它就分不清"刚传成功的"和"本来就失败的"。
      const snapshot = filesRef.current;
      const pendingFiles = snapshot.filter(f => f.status === 'pending' && f.file);
      const uploaded: UploadedFile[] = [];
      const failed: UploadFailure[] = [];

      // 本次没打算传、但同样不能放行的条目：此前重试仍失败的，以及仍在传的。
      // 漏掉它们，保存请求就会带着"缺图"的地址跑掉，而界面已跳到成功页。
      for (const fileItem of snapshot) {
        if (fileItem.status === 'error') {
          failed.push({ fileName: fileItem.fileName ?? '', message: fileItem.error || '上传失败' });
        } else if (fileItem.status === 'uploading') {
          failed.push({ fileName: fileItem.fileName ?? '', message: '上传尚未完成' });
        }
      }

      for (const fileItem of pendingFiles) {
        const result = await uploadFile(fileItem);
        if (result) {
          uploaded.push(result);
        } else {
          failed.push({ fileName: fileItem.fileName ?? '', message: '上传失败' });
        }
      }

      return { uploaded, failed };
    },
    dropFile: (url: string) => {
      // 只摘本地条目与 Blob 预览，不再碰服务端（见 FileUploadRef#dropFile）。
      for (const f of filesRef.current) {
        if (f.url === url && f.preview) {
          const index = previewsRef.current.indexOf(f.preview);
          if (index >= 0) previewsRef.current.splice(index, 1);
          URL.revokeObjectURL(f.preview);
        }
      }
      const next = filesRef.current.filter(f => f.url !== url);
      filesRef.current = next;
      setFiles(next);
    }
  }), [uploadFile]);

  const handleFiles = useCallback(async (selectedFiles: FileList | null) => {
    if (!selectedFiles) return;

    const newFiles: FileItem[] = [];

    // 用 `for...of` 遍历（`FileList` 可迭代，`lib` 里有 `dom.iterable`）：按下标取会得到
    // `File | undefined`，而这里每一条都必须存在——循环形态本身就消掉了那个不存在的情形。
    for (const file of Array.from(selectedFiles)) {
      if (filesRef.current.length + newFiles.length >= maxFiles) {
        onUploadError?.(`${t('upload.maxFiles')} ${maxFiles} ${t('upload.files')}`);
        break;
      }

      const error = validateFile(file);
      if (error) {
        onUploadError?.(error);
        continue;
      }

      const fileItem: FileItem = {
        uid: nextUid(),
        file,
        preview: createPreview(file),
        progress: 0,
        status: 'pending',
        fileName: file.name,
      };

      newFiles.push(fileItem);
    }

    // 同步写镜像（不等 useEffect）：同一帧内再触发一次选择时，下一次判断能立刻看到本次新增。
    filesRef.current = [...filesRef.current, ...newFiles];
    setFiles(prev => [...prev, ...newFiles]);

    if (autoUpload) {
      for (const fileItem of newFiles) {
        await uploadFile(fileItem);
      }
    }
  }, [maxFiles, autoUpload, onUploadError, t, validateFile, createPreview, uploadFile]);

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

  // 渲染用的 state 是唯一事实来源，镜像在每次渲染后跟上（handleFiles 里的同步写入负责消除同帧竞态）。
  useEffect(() => { filesRef.current = files; }, [files]);

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    handleFiles(e.target.files);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleRemove = async (uid: string, fileId?: number) => {
    const target = files.find(f => f.uid === uid);
    if (fileId) {
      try {
        await apiClient.deleteFile(fileId);
      } catch (error) {
        // A2：服务端删除失败时**不能**把条目从 UI 移走 —— 服务端还留着这个文件，
        // 而界面上它已经"消失"：用户以为删掉了，产品却仍引用着它（且再也点不到删除入口）。
        // 保留条目、标成错误态，并把原因交给调用方展示。
        console.error('Failed to delete file from server:', error);
        const reason = error instanceof Error && error.message ? error.message : '';
        const message = `删除文件失败${reason ? `：${reason}` : '，请稍后重试'}`;
        setFiles(prev => prev.map(f => f.uid === uid ? { ...f, status: 'error' as const, error: message } : f));
        onUploadError?.(message);
        return;
      }
    }

    // 同步维护 Blob URL 台账：先从 ref 里摘掉并回收，再更新 state。
    if (target?.preview) {
      const index = previewsRef.current.indexOf(target.preview);
      if (index >= 0) previewsRef.current.splice(index, 1);
      URL.revokeObjectURL(target.preview);
    }
    setFiles(prev => prev.filter(f => f.uid !== uid));
    // KV-29：父级图库是另一套状态，必须同步移除，否则保存时仍会提交这个已删除的地址。
    if (target?.url) {
      onUploadRemove?.({ id: fileId, url: target.url, fileUrl: target.url, originalName: target.fileName });
    }
  };

  const handleRetry = (fileItem: FileItem) => {
    uploadFile(fileItem);
  };

  return (
    <div className="w-full">
      <label
        htmlFor={inputId}
        className="block border-2 border-dashed rounded-2xl p-8 text-center cursor-pointer transition-all focus-within:ring-2 focus-within:ring-[var(--admin-cyan)]"
        style={{
          borderColor: isDragging ? 'var(--accent)' : 'var(--admin-border)',
          background: isDragging ? 'var(--accent-soft)' : 'transparent',
        }}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        {/* `sr-only` 而不是 `hidden`：`display:none` 的 input 无法聚焦，键盘用户就永远打不开选择框。
            视觉隐藏 + 原生可聚焦，配合 label 的 `focus-within` 才有可见焦点环。 */}
        <input
          id={inputId}
          ref={fileInputRef}
          type="file"
          accept={accept}
          multiple
          aria-label={t('upload.clickToUpload')}
          onChange={handleFileInputChange}
          className="sr-only"
        />

        <div className="flex flex-col items-center gap-3">
          <div
            className="w-12 h-12 rounded-full flex items-center justify-center"
            style={{ background: isDragging ? 'var(--accent-soft)' : 'var(--admin-bg-hover)' }}
          >
            <CloudUpload size={24} style={{ color: isDragging ? 'var(--admin-cyan)' : 'var(--admin-text-muted)' }} />
          </div>

          <div>
            <p className="text-base font-medium" style={{ color: 'var(--admin-text-secondary)' }}>
              {t('upload.dragHere')} <span style={{ color: 'var(--admin-cyan)' }}>{t('upload.clickToUpload')}</span>
            </p>
            <p className="text-sm mt-1" style={{ color: 'var(--admin-text-muted)' }}>
              {t('upload.supportedFormats')} {maxSize / 1024 / 1024}MB
            </p>
          </div>
        </div>
      </label>

      {files.length > 0 && (
        <div className="mt-4 grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {files.map((file) => (
            <div
              key={file.uid}
              className="relative group rounded-2xl overflow-hidden transition-shadow"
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
                    // blob: 只存在于浏览器，Next 优化器去拉 /_next/image?url=blob:... 会失败。
                    // 这里直接跳过优化，不要扩 unoptimizeImage()——它只认 http(s)。
                    unoptimized={file.preview.startsWith('blob:')}
                    sizes="(min-width: 1024px) 25vw, (min-width: 768px) 33vw, 50vw"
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
                  <Document size={48} style={{ color: 'var(--admin-text-muted)' }} />
                </div>
              )}

              <div className="p-2">
                <p className="text-xs truncate" style={{ color: 'var(--admin-text-secondary)' }} title={file.fileName}>
                  {file.fileName}
                </p>
                {file.status === 'pending' && (
                  <p className="text-xs mt-1" style={{ color: 'var(--admin-cyan)' }}>{t('upload.selected')}</p>
                )}
                {file.status === 'success' && (
                  <p className="text-xs mt-1" style={{ color: 'var(--admin-emerald)' }}>{t('upload.uploadSuccess')}</p>
                )}
                {file.status === 'error' && (
                  <p className="text-xs mt-1" style={{ color: 'var(--danger)' }} title={file.error}>
                    {file.error || t('upload.uploadFailed')}
                  </p>
                )}
              </div>

              <div className="absolute top-2 end-2 flex gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                {file.status === 'error' && (
                  <button
                    onClick={() => handleRetry(file)}
                    aria-label={`${t('upload.retry')} ${file.fileName ?? ''}`}
                    className="p-1 text-white rounded-full transition-colors"
                    style={{ background: 'var(--accent)' }}
                    onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--admin-cyan)'; }}
                    onMouseLeave={(e) => { e.currentTarget.style.background = 'var(--accent)'; }}
                    title={t('upload.retry')}
                  >
                    <Refresh size={16} />
                  </button>
                )}
                <button
                  onClick={() => handleRemove(file.uid, file.id)}
                  aria-label={`${t('upload.delete')} ${file.fileName ?? ''}`}
                  className="p-1 bg-[var(--danger)] text-white rounded-full hover:bg-[color-mix(in_srgb,var(--danger)_85%,#000)] transition-colors"
                  title={t('upload.delete')}
                >
                  <XMark size={16} />
                </button>
              </div>

              {file.status === 'success' && file.url && (
                <a
                  href={file.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="absolute bottom-2 start-2 end-2 py-1 text-white text-xs text-center rounded-2xl transition-colors"
                  style={{ background: 'var(--accent)' }}
                  onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--admin-cyan)'; }}
                  onMouseLeave={(e) => { e.currentTarget.style.background = 'var(--accent)'; }}
                >
                  {t('upload.viewFile')}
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
