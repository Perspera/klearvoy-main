'use client';

import React, { useState, useCallback } from 'react';
import Image from 'next/image';
import { useSearchParams } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { ContactFormData, FormErrors, validateForm } from '@/lib/contact-form';
import { resolveContactPrefillFromSearch } from '@/lib/contact-prefill';
import { apiClient } from '@/lib/api';
import { trackEvent } from '@/lib/analytics';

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

  const [formData, setFormData] = useState<ContactFormData>(() => ({
    name: '',
    email: '',
    phone: '',
    company: '',
    subject: prefillSubject,
    message: prefillMessage,
  }));
  const [subjectKey, setSubjectKey] = useState<SubjectKey | ''>(prefill.subjectKey ?? '');
  const [errors, setErrors] = useState<FormErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitStatus, setSubmitStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [statusMessage, setStatusMessage] = useState('');
  const [isCustomizeRequest, setIsCustomizeRequest] = useState(prefill.showCustomizeNotice);

  const handleBlur = useCallback((e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    // OP-54③：哨兵值改为稳定的错误码比对（validateForm 现返回错误码而非英文句子）
    const fieldErrors = validateForm({ name: name === 'name' ? value : 'x', email: name === 'email' ? value : 'x@y.z', message: name === 'message' ? value : 'valid message content' });
    if (fieldErrors[name as keyof FormErrors]) setErrors(prev => ({ ...prev, [name]: fieldErrors[name as keyof FormErrors] }));
    else setErrors(prev => { const n = { ...prev }; delete n[name as keyof FormErrors]; return n; });
  }, []);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target; setFormData(prev => ({ ...prev, [name]: value }));
    if (errors[name as keyof FormErrors]) setErrors(prev => { const n = { ...prev }; delete n[name as keyof FormErrors]; return n; });
  };

  const handleSubjectChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const key = e.target.value as SubjectKey | ''; setSubjectKey(key);
    if (key) setFormData(prev => ({ ...prev, subject: t(`contact.subjects.${key}`) }));
    else setFormData(prev => ({ ...prev, subject: '' }));
  };

  const resetForm = () => { setFormData({ name: '', email: '', phone: '', company: '', subject: '', message: '', website: '' }); setSubjectKey(''); setErrors({}); setSubmitStatus('idle'); setIsCustomizeRequest(false); };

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

  const ic = (name: string) => `w-full px-4 py-3 bg-white border rounded-2xl text-sm transition-all duration-200 outline-none ${errors[name] ? 'border-red-300 ring-2 ring-red-50' : 'border-zinc-200 focus:border-zinc-400 focus:ring-2 focus:ring-zinc-50'}`;

  const infoIcon = (d: string) => <div className="w-11 h-11 bg-zinc-50 rounded-xl flex items-center justify-center shrink-0"><svg className="w-5 h-5 text-zinc-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d={d} /></svg></div>;

  return (
    <div className="min-h-screen bg-white">
      {/* Hero */}
      <section className="relative min-h-[40vh] flex items-center bg-zinc-950 overflow-hidden">
        <div className="absolute inset-0">
          {/* 同 about：618px 竖版图铺 100vw 会放大近 3 倍，改用现有横版 home-banner-bg.png */}
          <Image src="/assets/images/hero/home-banner-bg.png" alt={t('contact.title')} fill className="object-cover opacity-50" preload sizes="100vw" quality={90} />
          <div className="absolute inset-0 bg-gradient-to-r from-zinc-950 via-zinc-950/60 to-zinc-950/20" />
        </div>
        <div className="relative z-10 max-w-7xl mx-auto px-6 lg:px-8 w-full py-24">
          <h1 className="text-4xl md:text-5xl font-semibold text-white tracking-tight">{t('contact.title')}</h1>
        </div>
      </section>

      {/* Content */}
      <section className="py-24 bg-white">
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-16">
            {/* Left — contact info (2/5) */}
            <div className="lg:col-span-2">
              <p className="text-xs font-medium uppercase tracking-[0.2em] text-zinc-400 mb-4">{t('contact.getInTouch')}</p>
              <h2 className="text-3xl font-semibold tracking-tight text-zinc-900 mb-10">{t('contact.letsDiscuss')}</h2>
              <div className="space-y-8">
                {/* Address */}
                <div className="flex items-start gap-4">
                  {infoIcon('M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0zM15 11a3 3 0 11-6 0 3 3 0 016 0z')}
                  <div>
                    <h3 className="text-sm font-semibold text-zinc-900 mb-1">{t('contact.factoryAddress')}</h3>
                    <p className="text-sm text-zinc-500 leading-relaxed" dangerouslySetInnerHTML={{ __html: t('contact.address') }} />
                    <a href="https://maps.google.com/?q=Block+B+No.168+Yihe+Industrial+Zone+Lishui+Town+Nanhai+Foshan" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-medium text-zinc-500 hover:text-zinc-900 transition-colors mt-2">{t('contact.viewOnMap')} &rarr;</a>
                  </div>
                </div>
                {/* Phone */}
                <div className="flex items-start gap-4">
                  {infoIcon('M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z')}
                  <div>
                    <h3 className="text-sm font-semibold text-zinc-900 mb-1">{t('contact.phone')}</h3>
                    <a href="tel:+8619878599413" className="text-sm text-zinc-500 hover:text-zinc-900 transition-colors">+86 198 7859 9413</a>
                  </div>
                </div>
                {/* Email */}
                <div className="flex items-start gap-4">
                  {infoIcon('M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z')}
                  <div>
                    <h3 className="text-sm font-semibold text-zinc-900 mb-1">{t('contact.email')}</h3>
                    <a href="mailto:info@klearvoy.com" className="text-sm text-zinc-500 hover:text-zinc-900 transition-colors">info@klearvoy.com</a>
                  </div>
                </div>
                {/* WhatsApp */}
                <div className="flex items-start gap-4">
                  {infoIcon('M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z')}
                  <div>
                    <h3 className="text-sm font-semibold text-zinc-900 mb-3">{t('contact.whatsapp')}</h3>
                    <div className="flex items-start gap-4">
                      <Image src="/assets/images/contact/whatsapp-qr-code.jpg" alt="WhatsApp QR Code" width={100} height={100} className="rounded-xl border border-zinc-100" loading="lazy" />
                      <div className="text-sm text-zinc-500 space-y-1">
                        <p>{t('contact.whatsappScan')}</p>
                        <a href="https://wa.me/8619878599413" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-medium text-zinc-600 hover:text-zinc-900 transition-colors">{t('contact.openWhatsapp')} &rarr;</a>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Right — form (3/5) */}
            <div className="lg:col-span-3">
              {submitStatus === 'success' ? (
                <div className="bg-zinc-50 p-10 rounded-2xl text-center">
                  <div className="w-16 h-16 bg-emerald-50 rounded-full flex items-center justify-center mx-auto mb-6"><svg className="w-8 h-8 text-emerald-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg></div>
                  <h3 className="text-2xl font-semibold text-zinc-900 mb-3">{t('contact.successTitle')}</h3>
                  <p className="text-zinc-500 mb-8">{t('contact.successMessage')}</p>
                  <button onClick={resetForm} className="inline-flex items-center bg-zinc-900 text-white px-8 py-3 text-sm font-medium rounded-2xl hover:bg-zinc-800 transition-all cursor-pointer gap-2">{t('contact.sendAnother')}</button>
                </div>
              ) : (
                <div className="bg-zinc-50 p-8 lg:p-10 rounded-2xl">
                  <h3 className="text-xl font-semibold text-zinc-900 mb-1">{t('contact.sendMessage')}</h3>
                  <p className="text-sm text-zinc-400 mb-6">{t('contact.replyNotice')}</p>

                  {submitStatus === 'error' && <div className="mb-6 p-4 bg-red-50 border border-red-100 text-red-700 rounded-2xl text-sm">{statusMessage || t('contact.errorMessage')}</div>}
                  {isCustomizeRequest && <div className="mb-6 p-4 bg-amber-50 border border-amber-100 text-amber-700 rounded-2xl text-sm font-medium">{t('contact.customizeRequest')}</div>}

                  <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                    {/*
                      OP-50 蜜罐：真实访客看不到它（绝对定位移出视口、tabIndex=-1 不可 Tab 到达），
                      但批量脚本会把页面上所有 input 一并填上——服务端见其非空即静默丢弃本次提交。
                      用 -start-[9999px]（= inset-inline-start）而非物理 -left-[9999px]：两个方向都是
                      移出视口，效果等价，但保持"方向类一律用逻辑属性"的口径，免得下次全量清扫时
                      被当成漏网的物理类（已实测该任意值负向逻辑类在 Tailwind v4 下确实生成）。
                    */}
                    <div className="absolute -start-[9999px] top-auto h-px w-px overflow-hidden">
                      <label className="sr-only" htmlFor="website">Website</label>
                      <input id="website" name="website" type="text" tabIndex={-1} autoComplete="off" value={formData.website ?? ''} onChange={handleChange} />
                    </div>
                    <div>
                      <label htmlFor="name" className="block text-sm font-medium text-zinc-700 mb-2">{t('contact.name')} <span className="text-red-400">*</span></label>
                      <input type="text" id="name" name="name" value={formData.name} onChange={handleChange} onBlur={handleBlur} className={ic('name')} placeholder={t('contact.name')} />
                      {errors.name && <p className="mt-1.5 text-xs text-red-500">{errors.name === 'required' ? t('contact.nameRequired') : t('contact.nameTooShort')}</p>}
                    </div>
                    <div>
                      <label htmlFor="email" className="block text-sm font-medium text-zinc-700 mb-2">{t('contact.emailLabel')} <span className="text-red-400">*</span></label>
                      <input type="email" id="email" name="email" value={formData.email} onChange={handleChange} onBlur={handleBlur} className={ic('email')} placeholder="your@email.com" />
                      {errors.email && <p className="mt-1.5 text-xs text-red-500">{errors.email === 'required' ? t('contact.emailRequired') : t('contact.emailInvalid')}</p>}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label htmlFor="phone" className="block text-sm font-medium text-zinc-700 mb-2">{t('contact.phoneLabel')}</label>
                        <input type="tel" id="phone" name="phone" value={formData.phone} onChange={handleChange} className="w-full px-4 py-3 bg-white border border-zinc-200 rounded-2xl text-sm outline-none focus:border-zinc-400 focus:ring-2 focus:ring-zinc-50 transition-all" placeholder="+86 138 0000 0000" />
                      </div>
                      <div>
                        <label htmlFor="company" className="block text-sm font-medium text-zinc-700 mb-2">{t('contact.company')}</label>
                        <input type="text" id="company" name="company" value={formData.company} onChange={handleChange} className="w-full px-4 py-3 bg-white border border-zinc-200 rounded-2xl text-sm outline-none focus:border-zinc-400 focus:ring-2 focus:ring-zinc-50 transition-all" placeholder={t('contact.company')} />
                      </div>
                    </div>
                    <div>
                      <label htmlFor="subjectSelect" className="block text-sm font-medium text-zinc-700 mb-2">{t('contact.subject')}</label>
                      <div className="relative">
                        <select id="subjectSelect" value={subjectKey} onChange={handleSubjectChange} className="w-full px-4 py-3 bg-white border border-zinc-200 rounded-2xl text-sm appearance-none cursor-pointer outline-none focus:border-zinc-400 focus:ring-2 focus:ring-zinc-50 transition-all" style={{ color: subjectKey ? 'var(--admin-text)' : 'var(--admin-text-muted)' }}>
                          <option value="">{t('contact.subjectPlaceholder')}</option>
                          {subjectKeys.map(k => <option key={k} value={k}>{t(`contact.subjects.${k}`)}</option>)}
                        </select>
                        <svg className="absolute end-4 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400 pointer-events-none" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" /></svg>
                      </div>
                    </div>
                    <div>
                      <label htmlFor="message" className="block text-sm font-medium text-zinc-700 mb-2">{t('contact.message')} <span className="text-red-400">*</span></label>
                      <textarea id="message" name="message" rows={5} value={formData.message} onChange={handleChange} onBlur={handleBlur} className={ic('message') + ' resize-none'} placeholder={t('contact.message')} />
                      {errors.message && <p className="mt-1.5 text-xs text-red-500">{errors.message === 'required' ? t('contact.messageRequired') : t('contact.messageTooShort')}</p>}
                    </div>
                    <button type="submit" disabled={isSubmitting}
                      className={`w-full py-3.5 text-sm font-semibold rounded-2xl transition-all duration-300 active:scale-[0.98] cursor-pointer ${isSubmitting ? 'bg-zinc-300 text-zinc-500 cursor-not-allowed' : 'bg-zinc-900 text-white hover:bg-zinc-800'}`}>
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
