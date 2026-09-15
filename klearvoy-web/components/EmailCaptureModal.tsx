'use client';

import React, { useState, useEffect, useId, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { apiClient } from '@/lib/api';
import { trackEvent } from '@/lib/analytics';
import { useFocusTrap } from '@/lib/useFocusTrap';

interface EmailCaptureModalProps {
  isOpen: boolean;
  resourceName: string;
  downloadUrl: string;
  onClose: () => void;
}

export default function EmailCaptureModal({
  isOpen,
  resourceName,
  downloadUrl,
  onClose,
}: EmailCaptureModalProps) {
  const { t } = useTranslation();
  const emailId = useId();
  const companyId = useId();
  const [email, setEmail] = useState('');
  const [company, setCompany] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  // OP-54①：此前 catch 里也 setSubmitted(true)，提交失败伪装成功——销售永远收不到这条线索。
  // 现在仍然不阻塞下载（设计如此），但成功页会明确告知"信息未能保存"。
  const [saveFailed, setSaveFailed] = useState(false);

  const dialogRef = useRef<HTMLDivElement>(null);
  // OP-60（焦点陷阱）/ OP-73 共用：把 Tab 焦点限制在弹窗内，关闭时还给打开者
  useFocusTrap(dialogRef, isOpen);

  // ESC 关闭
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const validateEmail = (val: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) {
      setError(t('emailCapture.emailRequired'));
      return;
    }
    if (!validateEmail(email.trim())) {
      setError(t('emailCapture.emailInvalid'));
      return;
    }

    setIsSubmitting(true);
    setError('');

    try {
      await apiClient.submitContact({
        // OP-37：线索工单此前硬编码中文前缀（9 种语言访客下载后销售收到的都是中文），
        // name 是硬编码假名 'Download Lead'。现按访客语言生成，name 取邮箱本地部分。
        name: email.trim().split('@')[0] || t('emailCapture.email'),
        email: email.trim(),
        company: company.trim() || undefined,
        subject: t('emailCapture.leadSubject', { name: resourceName }),
        message: company.trim()
          ? t('emailCapture.leadMessageCompany', { name: resourceName, email: email.trim(), company: company.trim() })
          : t('emailCapture.leadMessage', { name: resourceName, email: email.trim() }),
      });
      setSubmitted(true);
      trackEvent({ action: 'email_capture', category: 'lead_gen', label: resourceName });
    } catch {
      // 不阻塞下载（设计意图保留），但如实告知保存失败
      setSaveFailed(true);
      setSubmitted(true);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSkip = () => {
    triggerDownload();
  };

  const triggerDownload = () => {
    trackEvent({ action: 'download', category: 'engagement', label: resourceName });
    const a = document.createElement('a');
    a.href = downloadUrl;
    a.download = resourceName;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    onClose();
  };

  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={resourceName}
    >
      <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="bg-gradient-to-r from-primary to-gray-800 p-6 text-white text-center">
          <div className="w-14 h-14 bg-white/20 rounded-full flex items-center justify-center mx-auto mb-3">
            <svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
          </div>
          <h3 className="text-lg font-heading font-bold">
            {t('emailCapture.startDownload')}
          </h3>
          <p className="text-sm text-white/70 mt-1 truncate">{resourceName}</p>
        </div>

        {/* Form / Success */}
        <div className="p-6">
          {submitted ? (
            <div className="text-center py-4">
              <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
                <svg className="w-8 h-8 text-green-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
              </div>
              <p className="text-primary font-medium mb-4">
                {t('emailCapture.downloadStarting')}
              </p>
              {saveFailed && (
                <p role="alert" className="mb-4 mx-2 p-3 bg-amber-50 border border-amber-200 text-amber-700 text-sm rounded-lg">
                  {t('emailCapture.saveFailed')}
                </p>
              )}
              <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary mx-auto mb-4" />
              <button
                onClick={triggerDownload}
                className="text-accent-dark text-sm font-medium hover:underline cursor-pointer"
              >
                {t('emailCapture.downloadNotStart')}
              </button>
              <p className="text-xs text-gray-400 mt-4">
                {t('emailCapture.thankYouMessage')}
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <p className="text-sm text-secondary text-center">
                {t('emailCapture.enterEmailPrompt')}
              </p>

              {error && (
                <div role="alert" className="p-3 bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg">
                  {error}
                </div>
              )}

              <div>
                <label htmlFor={emailId} className="block text-sm font-medium text-primary mb-1.5">
                  {t('emailCapture.email')}
                </label>
                <input
                  type="email"
                  id={emailId}
                  value={email}
                  onChange={(e) => { setEmail(e.target.value); setError(''); }}
                  aria-invalid={!!error}
                  className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-accent focus:border-transparent transition-smooth"
                  placeholder="your@email.com"
                  autoFocus
                />
              </div>

              <div>
                <label htmlFor={companyId} className="block text-sm font-medium text-primary mb-1.5">
                  {t('emailCapture.companyOptional')}
                </label>
                <input
                  type="text"
                  id={companyId}
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                  className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-accent focus:border-transparent transition-smooth"
                  placeholder={t('emailCapture.companyPlaceholder')}
                />
              </div>

              <div className="flex flex-col gap-3 pt-2">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full py-3 bg-primary text-white text-sm font-semibold tracking-wider hover:bg-secondary transition-all duration-300 cursor-pointer rounded-full disabled:opacity-50"
                >
                  {isSubmitting ? (
                    <span className="inline-flex items-center gap-2">
                      <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white" />
                      {t('emailCapture.submitting')}
                    </span>
                  ) : (
                    t('emailCapture.submitAndDownload')
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleSkip}
                  className="text-sm text-gray-400 hover:text-gray-600 transition-colors cursor-pointer py-1"
                >
                  {t('emailCapture.skipAndDownload')}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
