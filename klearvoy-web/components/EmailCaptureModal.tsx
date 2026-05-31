'use client';

import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { apiClient } from '@/lib/api';
import { trackEvent } from '@/lib/analytics';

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
  const { i18n } = useTranslation();
  const isZh = i18n.language === 'zh';
  const [email, setEmail] = useState('');
  const [company, setCompany] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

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
      setError(isZh ? '请输入邮箱地址' : 'Please enter your email');
      return;
    }
    if (!validateEmail(email.trim())) {
      setError(isZh ? '请输入有效的邮箱地址' : 'Please enter a valid email');
      return;
    }

    setIsSubmitting(true);
    setError('');

    try {
      await apiClient.submitContact({
        name: 'Download Lead',
        email: email.trim(),
        company: company.trim() || undefined,
        subject: `下载: ${resourceName}`,
        message: `用户下载了 ${resourceName}，邮箱: ${email.trim()}${company ? `，公司: ${company.trim()}` : ''}`,
      });
      setSubmitted(true);
      trackEvent({ action: 'email_capture', category: 'lead_gen', label: resourceName });
    } catch {
      // 即使提交失败也不阻塞下载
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
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4" role="dialog" aria-modal="true" aria-label={resourceName}>
      <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="bg-gradient-to-r from-primary to-gray-800 p-6 text-white text-center">
          <div className="w-14 h-14 bg-white/20 rounded-full flex items-center justify-center mx-auto mb-3">
            <svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
          </div>
          <h3 className="text-lg font-heading font-bold">
            {isZh ? '开始下载' : 'Start Download'}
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
                {isZh ? '下载即将开始...' : 'Download starting...'}
              </p>
              <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary mx-auto mb-4" />
              <button
                onClick={triggerDownload}
                className="text-accent-dark text-sm font-medium hover:underline cursor-pointer"
              >
                {isZh ? '如未开始下载，点击此处' : 'Click here if download does not start'}
              </button>
              <p className="text-xs text-gray-400 mt-4">
                {isZh
                  ? '感谢您的关注，我们的销售团队稍后会与您联系。'
                  : 'Thanks for your interest. Our sales team will reach out soon.'}
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <p className="text-sm text-secondary text-center">
                {isZh
                  ? '请输入您的邮箱以获取下载链接（可跳过）'
                  : 'Enter your email to get the download link (optional)'}
              </p>

              {error && (
                <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg">
                  {error}
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-primary mb-1.5">
                  {isZh ? '邮箱' : 'Email'}
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => { setEmail(e.target.value); setError(''); }}
                  className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-accent focus:border-transparent transition-smooth"
                  placeholder="your@email.com"
                  autoFocus
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-primary mb-1.5">
                  {isZh ? '公司（选填）' : 'Company (optional)'}
                </label>
                <input
                  type="text"
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                  className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-accent focus:border-transparent transition-smooth"
                  placeholder={isZh ? '您的公司名称' : 'Your company name'}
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
                      {isZh ? '提交中...' : 'Submitting...'}
                    </span>
                  ) : (
                    isZh ? '提交并下载' : 'Submit & Download'
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleSkip}
                  className="text-sm text-gray-400 hover:text-gray-600 transition-colors cursor-pointer py-1"
                >
                  {isZh ? '跳过，直接下载 →' : 'Skip & Download →'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
