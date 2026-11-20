'use client';

import React, { useState, useCallback } from 'react';
import Image from 'next/image';
import { useSearchParams } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { CONTACT_LIMITS, ContactFormData, FormErrors, validateForm } from '@/lib/contact-form';
import { useFormState, fieldClass } from '@/lib/useFormState';
import AuthField from '@/components/auth/AuthField';
import AuthErrorBanner from '@/components/auth/AuthErrorBanner';
import { resolveContactPrefillFromSearch } from '@/lib/contact-prefill';
import { apiClient } from '@/lib/api';
import { trackEvent } from '@/lib/analytics';
import { CheckCircle, ChevronDown, Envelope, MapPin, Phone, WhatsappLogo } from '@/components/icons';
import type { IconProps } from '@/components/icons';

type SubjectKey = 'inquiry' | 'custom' | 'order' | 'partnership' | 'other';
const subjectKeys: SubjectKey[] = ['inquiry', 'custom', 'order', 'partnership', 'other'];

const ContactClient: React.FC = () => {
  const { t } = useTranslation();
  const searchParams = useSearchParams();

  /**
   * 预填直接在首次渲染时算出来，不再用 `useEffect` + `setState`：
   * - 旧写法会多发一轮渲染（React Compiler 的 react-hooks/set-state-in-effect 也会报错），
   *   而且首帧先画出空表单、再"跳"成预填内容；
   * - 预填类型由发起页显式声明（`?type=custom` / `?type=project`），不再靠嗅探文案语言 ——
   *   旧做法只在中文/英文下生效，其余 8~9 种语言一律命中不了。判断逻辑集中在
   *   lib/contact-prefill.ts，有单测守着。
   */
  const prefill = resolveContactPrefillFromSearch(searchParams.toString());
  const prefillSubject = searchParams.get('subject') ?? '';
  const prefillMessage = searchParams.get('message') ?? '';

  // 默认选中「产品咨询」：此前 subjectKey 初始为 ''，原生下拉里占位项带勾、看起来像
  // 一个可选项（手机上表现为"请选择咨询类型怎么选/选了没反应"）。改成进来就有一个真实
  // 类型，占位项只作提示且 disabled，不能再被选回去。
  // 有 URL 预填（subject 或 type）时不覆盖调用方的意图。
  const initialSubjectKey: SubjectKey | '' = prefill.subjectKey ?? (prefillSubject ? '' : 'inquiry');

  // 表单状态机（values/errors/isSubmitting + handleChange/clearFieldError）收敛到 lib/useFormState.ts，
  // 与 login/register 共用同一套"改输入即清该字段错误"的逻辑，不再各写一份。
  const { values: formData, setValues, errors, setErrors, isSubmitting, setIsSubmitting, handleChange, clearFieldError } = useFormState<ContactFormData>(() => ({ name: '', email: '', phone: '', company: '', subject: prefillSubject || (initialSubjectKey ? t(`contact.subjects.${initialSubjectKey}`) : ''), message: prefillMessage }));
  const [subjectKey, setSubjectKey] = useState<SubjectKey | ''>(initialSubjectKey);
  const [submitStatus, setSubmitStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [statusMessage, setStatusMessage] = useState('');
  const [isCustomizeRequest, setIsCustomizeRequest] = useState(prefill.showCustomizeNotice);

  const handleBlur = useCallback((e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    // OP-54③：哨兵值改为稳定的错误码比对（validateForm 现返回错误码而非英文句子）
    const fieldErrors = validateForm({ name: name === 'name' ? value : 'x', email: name === 'email' ? value : 'x@y.z', message: name === 'message' ? value : 'valid message content' });
    if (fieldErrors[name as keyof FormErrors]) setErrors(prev => ({ ...prev, [name]: fieldErrors[name as keyof FormErrors] }));
    else clearFieldError(name);
  }, [setErrors, clearFieldError]);

  const handleSubjectChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const key = e.target.value as SubjectKey | ''; setSubjectKey(key);
    clearFieldError('subject');
    if (key) setValues(prev => ({ ...prev, subject: t(`contact.subjects.${key}`) }));
    else setValues(prev => ({ ...prev, subject: '' }));
  };

  const fieldErr = (field: 'name' | 'email' | 'phone' | 'company' | 'subject' | 'message'): string | undefined => {
    const code = errors[field];
    if (!code) return undefined;
    if (code === 'required') {
      if (field === 'name') return t('contact.nameRequired');
      if (field === 'email') return t('contact.emailRequired');
      if (field === 'message') return t('contact.messageRequired');
    }
    if (code === 'tooShort') {
      if (field === 'name') return t('contact.nameTooShort');
      if (field === 'message') return t('contact.messageTooShort');
    }
    if (code === 'tooLong') return t(`contact.${field}TooLong`);
    if (code === 'emailInvalid') return t('contact.emailInvalid');
    return undefined;
  };

  const resetForm = () => {
    setValues({ name: '', email: '', phone: '', company: '', subject: '', message: '', website: '' });
    setSubjectKey(''); setErrors({}); setSubmitStatus('idle'); setIsCustomizeRequest(false);
    // 「再发一条」重建表单后焦点原本停在已被卸载的按钮上，键盘用户要从头 Tab。
    // 等 React 提交完 DOM 再把焦点放到第一个字段；首屏有 CSS 默认焦点环（3.87:1）。
    requestAnimationFrame(() => document.getElementById('name')?.focus());
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault(); setSubmitStatus('idle'); setStatusMessage('');
    const errs = validateForm(formData); if (Object.keys(errs).length > 0) { setErrors(errs); return; }
    setIsSubmitting(true);
    try {
      const result = await apiClient.sendContactForm(formData);
      if (result.success) { setSubmitStatus('success'); setStatusMessage(result.message || t('contact.successMessage')); trackEvent({ action: 'contact_form_submit', category: 'conversion', label: formData.subject || 'inquiry' }); }
      else { setSubmitStatus('error'); setStatusMessage(result.message || t('contact.errorMessage')); }
    } catch { setSubmitStatus('error'); setStatusMessage(t('contact.errorMessage')); }
    finally { setIsSubmitting(false); }
  };

  const ic = (name: string) => fieldClass(!!errors[name]);

  // 传组件引用而不是 SVG 路径字符串：换图标库时只改 import，调用点一行不动。
  const infoIcon = (Icon: React.ComponentType<IconProps>) => (
    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--accent-soft)]">
      <Icon size={20} className="text-accent-deep" />
    </div>
  );

  return (
    <div className="min-h-dvh bg-white">
      {/* Hero */}
      <section className="relative flex min-h-[min(340px,62svh)] items-center overflow-hidden bg-ink">
        <div className="absolute inset-0">
          {/* 同 about：618px 竖版图铺 100vw 会放大近 3 倍，改用现有横版 home-banner-bg.png */}
          <Image src="/assets/images/hero/home-banner-bg.png" alt="" fill className="object-cover opacity-50" preload sizes="100vw" quality={90} />
          <div className="absolute inset-0 bg-gradient-to-r rtl:bg-gradient-to-l from-ink via-ink/60 to-ink/25" />
        </div>
        <div className="relative z-10 mx-auto w-full max-w-7xl px-6 py-16 lg:px-8 lg:py-hero">
          <span aria-hidden="true" className="mb-5 block h-[3px] w-9 rounded-full bg-accent" />
          <h1 className="text-h1 text-white">{t('contact.title')}</h1>
        </div>
      </section>

      {/* Content */}
      <section className="bg-white py-section">
        <div className="mx-auto max-w-7xl px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-16 lg:grid-cols-5">
            {/* Left — contact info (2/5) */}
            <div className="lg:col-span-2">
              <span aria-hidden="true" className="mb-4 block h-[3px] w-9 rounded-full bg-accent" />
              <p className="mb-4 text-caption font-medium uppercase tracking-[0.2em] text-zinc-500">{t('contact.getInTouch')}</p>
              <h2 className="mb-10 text-h2 text-ink">{t('contact.letsDiscuss')}</h2>
              <div className="space-y-8">
                {/* Address */}
                <div className="flex items-start gap-4">
                  {infoIcon(MapPin)}
                  <div>
                    <h3 className="mb-1 text-body-sm font-semibold text-ink">{t('contact.factoryAddress')}</h3>
                    {/* ⚠️ `dangerouslySetInnerHTML` 保留，但**只允许**受控的静态文案：
                        源是 `i18n/locales/*.ts` 里的 `contact.address`（各语言手写、随发布走代码评审），
                        其中只用到 `<br />` 换行；**不来自后台字典 / 系统设置 / 任何用户输入**，
                        也没有读取 `settings` 的分支。若要改成后台可配，必须同时换成纯文本渲染
                        （或先做 HTML 白名单），不能直接把这个入口接到可写数据上。 */}
                    <p className="text-sm text-zinc-500 leading-relaxed" dangerouslySetInnerHTML={{ __html: t('contact.address') }} />
                    <a href="https://maps.google.com/?q=Block+B+No.168+Yihe+Industrial+Zone+Lishui+Town+Nanhai+Foshan" target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-1 text-caption font-medium text-accent-deep transition-colors hover:text-accent">{t('contact.viewOnMap')} &rarr;</a>
                  </div>
                </div>
                {/* Phone */}
                <div className="flex items-start gap-4">
                  {infoIcon(Phone)}
                  <div>
                    <h3 className="mb-1 text-body-sm font-semibold text-ink">{t('contact.phone')}</h3>
                    <a href="tel:+8619878599413" className="text-body-sm text-zinc-600 transition-colors hover:text-ink">+86 198 7859 9413</a>
                  </div>
                </div>
                {/* Email */}
                <div className="flex items-start gap-4">
                  {infoIcon(Envelope)}
                  <div>
                    <h3 className="mb-1 text-body-sm font-semibold text-ink">{t('contact.email')}</h3>
                    <a href="mailto:info@klearvoy.com" className="text-body-sm text-zinc-600 transition-colors hover:text-ink">info@klearvoy.com</a>
                  </div>
                </div>
                {/* WhatsApp */}
                <div className="flex items-start gap-4">
                  {infoIcon(WhatsappLogo)}
                  <div>
                    <h3 className="mb-3 text-body-sm font-semibold text-ink">{t('contact.whatsapp')}</h3>
                    <div className="flex items-start gap-4">
                      <Image src="/assets/images/contact/whatsapp-qr-code.jpg" alt={t('contact.whatsappScan')} width={100} height={100} className="rounded-2xl border border-[var(--border-soft)]" loading="lazy" />
                      <div className="space-y-1 text-body-sm text-zinc-600">
                        <p>{t('contact.whatsappScan')}</p>
                        <a href="https://wa.me/8619878599413" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-caption font-medium text-accent-deep transition-colors hover:text-accent">{t('contact.openWhatsapp')} &rarr;</a>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Right — form (3/5) */}
            <div className="lg:col-span-3">
              {submitStatus === 'success' ? (
                <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--surface)] p-10 text-center" role="status">
                  <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-full bg-[var(--success-soft)]"><CheckCircle size={32} className="text-[var(--success)]" /></div>
                  <h3 className="mb-3 text-h2 text-ink">{t('contact.successTitle')}</h3>
                  <p className="mb-8 text-zinc-600">{t('contact.successMessage')}</p>
                  <button onClick={resetForm} className="btn-primary">{t('contact.sendAnother')}</button>
                </div>
              ) : (
                <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--surface)] p-8 lg:p-10">
                  <h3 className="mb-1 text-h4 text-ink">{t('contact.sendMessage')}</h3>
                  <p className="mb-6 text-body-sm text-zinc-600">{t('contact.replyNotice')}</p>

                  {/* KV-07：整次提交失败也要 role="alert"（字段错误已走 AuthField）。 */}
                  {submitStatus === 'error' && <AuthErrorBanner message={statusMessage || t('contact.errorMessage')} />}
                  {isCustomizeRequest && <div className="mb-6 p-4 bg-[var(--warning-soft)] border border-[color-mix(in_srgb,var(--warning)_30%,transparent)] text-[var(--warning)] rounded-2xl text-sm font-medium">{t('contact.customizeRequest')}</div>}

                  <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                    {/*
                      OP-50 蜜罐：真实访客看不到它（绝对定位移出视口、tabIndex=-1 不可 Tab 到达），
                      外层 aria-hidden 让读屏读序也不会念出硬编码的 Website。
                      批量脚本会把页面上所有 input 一并填上——服务端见其非空即静默丢弃本次提交。
                      诱饵文案不翻译，这里也不加 maxLength：超长 website 仍由服务端返回受理同形体。
                      用 -start-[9999px]（= inset-inline-start）而非物理 -left-[9999px]：两个方向都是
                      移出视口，效果等价，但保持"方向类一律用逻辑属性"的口径，免得下次全量清扫时
                      被当成漏网的物理类（已实测该任意值负向逻辑类在 Tailwind v4 下确实生成）。
                    */}
                    {/* KV-10：蜜罐对读屏隐藏；移出视口 + tabIndex=-1 只挡住了键盘。 */}
                    <div aria-hidden="true" className="absolute -start-[9999px] top-auto h-px w-px overflow-hidden">
                      <label className="sr-only" htmlFor="website">Website</label>
                      <input id="website" name="website" type="text" tabIndex={-1} autoComplete="off" value={formData.website ?? ''} onChange={handleChange} />
                    </div>
                    {/*
                      contact 此前是三个表单里唯一"提交失败读屏静默"的：name/email/message 的错误行
                      只有 `className`、既没有 role="alert" 也没有稳定 id，对应输入框也没有
                      aria-invalid/aria-describedby（login/register 三件套齐全）。所以这里改用
                      AuthField 并补齐 aria——**这不是重构顺带引入的副作用，而是把 contact 补齐到与
                      login/register 同一口径**（OP-36 当初要消灭的正是这种形状）。
                      必填星号随之从 `<span>*</span>` 归一为 AuthField 的 `ms-0.5`（+2px 间距），
                      逻辑属性写法与本仓方向类口径一致，属有意接受。
                    */}
                    <AuthField id="name" label={t('contact.name')} req err={fieldErr('name')}>
                      <input type="text" id="name" name="name" value={formData.name} onChange={handleChange} onBlur={handleBlur} maxLength={CONTACT_LIMITS.name} aria-invalid={!!errors.name} aria-describedby={errors.name ? 'name-error' : undefined} className={ic('name')} placeholder={t('contact.name')} />
                    </AuthField>
                    <AuthField id="email" label={t('contact.emailLabel')} req err={fieldErr('email')}>
                      <input type="email" id="email" name="email" value={formData.email} onChange={handleChange} onBlur={handleBlur} maxLength={CONTACT_LIMITS.email} aria-invalid={!!errors.email} aria-describedby={errors.email ? 'email-error' : undefined} className={ic('email')} placeholder="your@email.com" />
                    </AuthField>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {/* 电话不设 maxLength：超长给出错误，不把号码截成另一个号码。 */}
                      <AuthField id="phone" label={t('contact.phoneLabel')} err={fieldErr('phone')}>
                        <input type="tel" id="phone" name="phone" value={formData.phone} onChange={handleChange} aria-invalid={!!errors.phone} aria-describedby={errors.phone ? 'phone-error' : undefined} className={ic('phone')} placeholder="+86 138 0000 0000" />
                      </AuthField>
                      <AuthField id="company" label={t('contact.company')} err={fieldErr('company')}>
                        <input type="text" id="company" name="company" value={formData.company} onChange={handleChange} maxLength={CONTACT_LIMITS.company} aria-invalid={!!errors.company} aria-describedby={errors.company ? 'company-error' : undefined} className={ic('company')} placeholder={t('contact.company')} />
                      </AuthField>
                    </div>
                    <AuthField id="subjectSelect" label={t('contact.subject')} req err={fieldErr('subject')}>
                      <div className="relative">
                        <select id="subjectSelect" value={subjectKey} onChange={handleSubjectChange} aria-invalid={!!errors.subject} aria-describedby={errors.subject ? 'subjectSelect-error' : undefined} className="w-full min-h-11 cursor-pointer appearance-none rounded-2xl border border-[var(--border)] bg-white px-4 py-3 text-body-sm text-ink transition-all">
                          {/* 占位项 disabled：原生 select 里它不再能被选回去（选回去等于没填类型）。 */}
                          <option value="" disabled>{t('contact.subjectPlaceholder')}</option>
                          {subjectKeys.map(k => <option key={k} value={k}>{t(`contact.subjects.${k}`)}</option>)}
                        </select>
                        <ChevronDown size={16} className="absolute end-4 top-1/2 -translate-y-1/2 text-zinc-500 pointer-events-none" />
                      </div>
                    </AuthField>
                    <AuthField id="message" label={t('contact.message')} req err={fieldErr('message')}>
                      <textarea id="message" name="message" rows={5} value={formData.message} onChange={handleChange} onBlur={handleBlur} maxLength={CONTACT_LIMITS.message} aria-invalid={!!errors.message} aria-describedby={errors.message ? 'message-error' : undefined} className={ic('message') + ' resize-none'} placeholder={t('contact.message')} />
                    </AuthField>
                    <button type="submit" disabled={isSubmitting}
                      className={`btn-primary w-full ${isSubmitting ? 'bg-zinc-300 text-zinc-500 cursor-not-allowed' : ''}`}>
                      {isSubmitting ? t('contact.sending') : t('contact.send')}
                    </button>
                  </form>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};

export default ContactClient;
