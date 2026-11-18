'use client';

import React, { useState, useEffect, useId, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { apiClient } from '@/lib/api';
import { trackEvent } from '@/lib/analytics';
import { CONTACT_LIMITS } from '@/lib/contact-form';
import { useFocusTrap } from '@/lib/useFocusTrap';
import { isEmail } from '@/lib/useFormState';
import { Check, Download } from '@/components/icons';

interface EmailCaptureModalProps {
  isOpen: boolean;
  resourceName: string;
  downloadUrl: string;
  onClose: () => void;
}

/**
 * 下载前的邮箱留资弹窗。
 *
 * 设计语言（2026-09-16 重写）：此前这是全站最后一个"旧设计系统孤岛"——
 * 渐变头（`bg-gradient-to-r from-primary to-gray-800`）、`green-100/green-500` 成功色、
 * 一律 `rounded-full` 的按钮、以及冷灰 `gray-*` 输入框。而全站早已是
 * 「zinc 单色 + 青瓷刻线」：暗色块用 zinc-900、成功态用 success token、控件用 rounded-2xl。
 * 现在按 ContactClient 成功态的同一套口径重写，两个"提交后成功"的界面不再各说一套。
 *
 * 无障碍：焦点陷阱 + 焦点归还走共享原语 `useFocusTrap`（OP-73 起三个弹窗共用一份，
 * 另两处是 AdminDialog 与下载页的视频预览）；ESC 关闭；打开期间锁定背景滚动
 * （与 AdminDialog 同口径——此前漏了这条，弹窗里滚鼠标会让背后的整页跟着动，
 * 看起来像两层页面在打架）。
 */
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

  // 打开期间锁定背景滚动（与 AdminDialog 同一口径）。
  // 保存原值再还原：别直接写回 ''，那会把别的组件（或路由切换前的状态）设的值抹掉。
  useEffect(() => {
    if (!isOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const emailValue = email.trim();
    if (!emailValue) {
      setError(t('emailCapture.emailRequired'));
      return;
    }
    // 与联系表同一上限。超长不截断、不提交：截短是另一个地址，接口仍会 400，线索会丢。
    if (emailValue.length > CONTACT_LIMITS.email) {
      setError(t('contact.emailTooLong'));
      return;
    }
    if (!isEmail(emailValue)) {
      setError(t('emailCapture.emailInvalid'));
      return;
    }

    setIsSubmitting(true);
    setError('');

    try {
      // 公司、主题、留言与姓名一样在提交前截断（200 / 200 / 5000）。
      // 资源名或公司名一长，就不会把整段留资打成 400。
      const companyValue = company.trim().slice(0, 200);
      await apiClient.submitContact({
        // OP-37：name 取邮箱本地部分，不再用硬编码假名。
        // contacts.name 上限 100。本地部分更长时截到 100，完整邮箱仍放在 email。
        // 只截姓名不够：Hibernate @Email 会先以本地部分 64 字拒绝，线索照样 400。
        // 公开留资改与 isEmail 同一形态，见 ContactCreateRequest.email。
        name: (emailValue.split('@')[0] || t('emailCapture.email')).slice(0, 100),
        email: emailValue,
        company: companyValue || undefined,
        // 主题 / 留言由资源名和公司拼出来，资源名一长就会超过 200 / 5000。
        subject: t('emailCapture.leadSubject', { name: resourceName }).slice(0, 200),
        message: (companyValue
          ? t('emailCapture.leadMessageCompany', { name: resourceName, email: emailValue, company: companyValue })
          : t('emailCapture.leadMessage', { name: resourceName, email: emailValue })
        ).slice(0, 5000),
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
      className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-[60] p-4"
      role="dialog"
      aria-modal="true"
      aria-label={resourceName}
    >
      <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl overflow-hidden">
        {/* Header —— 暗色实底 + 顶部青瓷刻线，取代此前的青紫渐变头。
            刻线与全站 eyebrow 体系同源（HomeClient hero 的 3px 刻线即此处同款）。 */}
        <div className="relative bg-zinc-900 p-6 text-center text-white">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-accent" />
          <div className="w-14 h-14 bg-white/10 rounded-full flex items-center justify-center mx-auto mb-3">
            <Download size={28} />
          </div>
          <h3 className="text-lg font-semibold">
            {t('emailCapture.startDownload')}
          </h3>
          {/* zinc-400 落在 zinc-900 上约 6.6:1，过 AA */}
          <p className="text-sm text-zinc-400 mt-1 truncate">{resourceName}</p>
        </div>

        {/* Form / Success */}
        <div className="p-6">
          {submitted ? (
            <div className="text-center py-4">
              {/* 成功色统一到 emerald（与 ContactClient 成功态同款），
                  不再用 green-100/green-500 —— 那是旧设计系统里的另一条绿。 */}
              <div className="w-16 h-16 bg-[var(--success-soft)] rounded-full flex items-center justify-center mx-auto mb-4">
                <Check size={32} className="text-[var(--success)]" />
              </div>
              <p className="text-zinc-900 font-medium mb-4">
                {t('emailCapture.downloadStarting')}
              </p>
              {saveFailed && (
                <p role="alert" className="mb-4 mx-2 p-3 bg-[var(--warning-soft)] border border-[color-mix(in_srgb,var(--warning)_30%,transparent)] text-[var(--warning)] text-sm rounded-2xl">
                  {t('emailCapture.saveFailed')}
                </p>
              )}
              <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-zinc-900 mx-auto mb-4" />
              <button
                onClick={triggerDownload}
                className="text-zinc-900 text-sm font-medium underline cursor-pointer hover:text-zinc-600 transition-colors"
              >
                {t('emailCapture.downloadNotStart')}
              </button>
              <p className="text-xs text-zinc-500 mt-4">
                {t('emailCapture.thankYouMessage')}
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <p className="text-sm text-zinc-500 text-center">
                {t('emailCapture.enterEmailPrompt')}
              </p>

              {error && (
                <div role="alert" className="p-3 bg-[var(--danger-soft)] border border-[color-mix(in_srgb,var(--danger)_30%,transparent)] text-[var(--danger)] text-sm rounded-2xl">
                  {error}
                </div>
              )}

              <div>
                <label htmlFor={emailId} className="block text-sm font-medium text-zinc-900 mb-1.5">
                  {t('emailCapture.email')}
                </label>
                <input
                  type="email"
                  id={emailId}
                  value={email}
                  onChange={(e) => { setEmail(e.target.value); setError(''); }}
                  maxLength={CONTACT_LIMITS.email}
                  aria-invalid={!!error}
                  /* 焦点环不在这里写：`globals.css` 给 `main :is(input,select,textarea)`
                     一条默认的 2px 深灰环（对白底 3.87:1），公开页表单共用同一条口径。
                     此前这里手写过 focus:border-zinc-900，是因为当时 ContactClient 的
                     `focus:ring-zinc-50` 在白底上等于没有；那个弱口径已移除。 */
                  className="w-full px-4 py-3 bg-white border border-zinc-200 rounded-2xl text-sm transition-all"
                  placeholder="your@email.com"
                  autoFocus
                />
              </div>

              <div>
                <label htmlFor={companyId} className="block text-sm font-medium text-zinc-900 mb-1.5">
                  {t('emailCapture.companyOptional')}
                </label>
                <input
                  type="text"
                  id={companyId}
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                  className="w-full px-4 py-3 bg-white border border-zinc-200 rounded-2xl text-sm transition-all"
                  placeholder={t('emailCapture.companyPlaceholder')}
                />
              </div>

              <div className="flex flex-col gap-3 pt-2">
                {/* 走 .btn-primary 工具类：焦点环、44px 命中区、按压反馈都在类里，
                    不必在每个按钮上再抄一遍（抄一遍就会漏一处——此前这里就没有焦点环）。 */}
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="btn-primary w-full disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isSubmitting ? (
                    <span className="inline-flex items-center gap-2">
                      {/* 用 <span> 而不是 <div>：<button> 的内容模型是 phrasing content，
                          块级元素嵌在里面是无效结构（`lib/a11y.test.ts` 守卫）。inline-block 保住尺寸。 */}
                      <span className="inline-block animate-spin rounded-full h-4 w-4 border-b-2 border-white" />
                      {t('emailCapture.submitting')}
                    </span>
                  ) : (
                    t('emailCapture.submitAndDownload')
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleSkip}
                  className="text-sm text-zinc-500 hover:text-zinc-900 transition-colors cursor-pointer py-1"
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
