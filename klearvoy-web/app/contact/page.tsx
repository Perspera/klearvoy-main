'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Image from 'next/image';
import { useTranslation } from 'react-i18next';
import { ContactFormData, FormErrors, validateForm } from '@/lib/contact-form';
import { apiClient } from '@/lib/api';
import { trackEvent } from '@/lib/analytics';

type SubjectKey = 'inquiry' | 'custom' | 'order' | 'partnership' | 'other';

const subjectKeys: SubjectKey[] = ['inquiry', 'custom', 'order', 'partnership', 'other'];

const submitSubjectMap: Record<SubjectKey, string> = {
  inquiry: 'Product Inquiry',
  custom: 'Customization Request',
  order: 'Order Quote',
  partnership: 'Partnership',
  other: 'Other',
};

const ContactPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const isZh = i18n.language === 'zh';

  const [formData, setFormData] = useState<ContactFormData>({
    name: '',
    email: '',
    phone: '',
    company: '',
    subject: '',
    message: '',
  });
  const [subjectKey, setSubjectKey] = useState<SubjectKey | ''>('');

  const [errors, setErrors] = useState<FormErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitStatus, setSubmitStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [statusMessage, setStatusMessage] = useState('');
  const [isCustomizeRequest, setIsCustomizeRequest] = useState(false);

  // 从 URL 参数预填表单
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const urlParams = new URLSearchParams(window.location.search);
      const subject = urlParams.get('subject');
      const message = urlParams.get('message');

      if (subject || message) {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setFormData((prev) => ({
          ...prev,
          subject: subject || prev.subject,
          message: message || prev.message,
        }));

        if (subject?.includes('定制') || subject?.includes('Customize')) {
          setIsCustomizeRequest(true);
          setSubjectKey('custom');
        }
      }
    }
  }, []);

  // 实时验证单个字段（onBlur）
  const handleBlur = useCallback(
    (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      const { name, value } = e.target;
      const fieldErrors = validateForm({
        name: name === 'name' ? value : 'valid',
        email: name === 'email' ? value : 'valid@email.com',
        message: name === 'message' ? value : 'valid message content',
      });

      if (fieldErrors[name as keyof FormErrors]) {
        setErrors((prev) => ({
          ...prev,
          [name]: fieldErrors[name as keyof FormErrors],
        }));
      } else {
        setErrors((prev) => {
          const next = { ...prev };
          delete next[name as keyof FormErrors];
          return next;
        });
      }
    },
    []
  );

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    // 输入时清除对应字段错误
    if (errors[name as keyof FormErrors]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[name as keyof FormErrors];
        return next;
      });
    }
  };

  const handleSubjectChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const key = e.target.value as SubjectKey | '';
    setSubjectKey(key);
    if (key) {
      const label = isZh
        ? {
            inquiry: '产品咨询',
            custom: '定制需求',
            order: '订单询价',
            partnership: '商务合作',
            other: '其他',
          }[key]
        : submitSubjectMap[key];
      setFormData((prev) => ({ ...prev, subject: label }));
    } else {
      setFormData((prev) => ({ ...prev, subject: '' }));
    }
  };

  const resetForm = () => {
    setFormData({ name: '', email: '', phone: '', company: '', subject: '', message: '' });
    setSubjectKey('');
    setErrors({});
    setSubmitStatus('idle');
    setIsCustomizeRequest(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitStatus('idle');
    setStatusMessage('');

    const validationErrors = validateForm(formData);
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await apiClient.sendContactForm(formData);
      if (result.success) {
        setSubmitStatus('success');
        setStatusMessage(result.message || t('contact.successMessage'));
        trackEvent({
          action: 'contact_form_submit',
          category: 'conversion',
          label: formData.subject || 'inquiry',
        });
      } else {
        setSubmitStatus('error');
        setStatusMessage(result.message || t('contact.errorMessage'));
      }
    } catch {
      setSubmitStatus('error');
      setStatusMessage(t('contact.errorMessage'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-background">
      {/* Hero Banner */}
      <section className="relative h-[50vh] flex items-center">
        <div className="absolute inset-0">
          <Image
            src="/assets/images/company/production-equipment-reference.png"
            alt={t('contact.title')}
            fill
            className="object-cover"
            priority
            sizes="100vw"
            quality={90}
          />
          <div className="absolute inset-0 bg-black/50" />
        </div>
        <div className="relative z-10 max-w-7xl mx-auto px-6 lg:px-8 w-full">
          <h1 className="text-5xl md:text-6xl font-heading font-bold text-white">
            {t('contact.title')}
          </h1>
        </div>
      </section>

      {/* Contact Content */}
      <section className="py-24 bg-white">
        <div className="max-w-7xl mx-auto px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-16">
            {/* ===== 左侧：联系信息 ===== */}
            <div>
              <p className="text-sm tracking-widest text-accent-dark mb-4 uppercase">
                {t('contact.getInTouch').toUpperCase()}
              </p>
              <h2 className="text-4xl font-heading font-bold text-primary mb-8">
                {t('contact.letsDiscuss')}
              </h2>

              <div className="space-y-8">
                {/* 工厂地址 + 地图链接 */}
                <div className="flex items-start gap-4 group">
                  <div className="w-12 h-12 bg-accent/10 rounded-full flex items-center justify-center flex-shrink-0 mt-1">
                    <svg
                      className="w-6 h-6 text-accent-dark"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={1.5}
                        d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"
                      />
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={1.5}
                        d="M15 11a3 3 0 11-6 0 3 3 0 016 0z"
                      />
                    </svg>
                  </div>
                  <div>
                    <h3 className="text-lg font-heading font-semibold text-primary mb-2">
                      {t('contact.factoryAddress')}
                    </h3>
                    <p
                      className="text-secondary leading-relaxed"
                      dangerouslySetInnerHTML={{ __html: t('contact.address') }}
                    />
                    <a
                      href={isZh
                        ? 'https://j.map.baidu.com/example'
                        : 'https://maps.google.com/?q=Block+B+No.168+Yihe+Industrial+Zone+Lishui+Town+Nanhai+Foshan'
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-sm text-accent-dark hover:text-accent transition-colors mt-2"
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                      </svg>
                      {t('contact.viewOnMap')}
                    </a>
                  </div>
                </div>

                {/* 电话 - 可点击拨打 */}
                <div className="flex items-start gap-4">
                  <div className="w-12 h-12 bg-accent/10 rounded-full flex items-center justify-center flex-shrink-0">
                    <svg
                      className="w-6 h-6 text-accent-dark"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={1.5}
                        d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z"
                      />
                    </svg>
                  </div>
                  <div>
                    <h3 className="text-lg font-heading font-semibold text-primary mb-2">
                      {t('contact.phone')}
                    </h3>
                    <a
                      href="tel:+8619878599413"
                      className="text-secondary hover:text-accent-dark transition-colors text-lg font-medium"
                    >
                      +86 198 7859 9413
                    </a>
                  </div>
                </div>

                {/* 邮箱 - 可点击 */}
                <div className="flex items-start gap-4">
                  <div className="w-12 h-12 bg-accent/10 rounded-full flex items-center justify-center flex-shrink-0">
                    <svg
                      className="w-6 h-6 text-accent-dark"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={1.5}
                        d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"
                      />
                    </svg>
                  </div>
                  <div>
                    <h3 className="text-lg font-heading font-semibold text-primary mb-2">
                      {t('contact.email')}
                    </h3>
                    <a
                      href="mailto:info@klearvoy.com"
                      className="text-secondary hover:text-accent-dark transition-colors"
                    >
                      info@klearvoy.com
                    </a>
                  </div>
                </div>

                {/* WhatsApp */}
                <div className="flex items-start gap-4">
                  <div className="w-12 h-12 bg-accent/10 rounded-full flex items-center justify-center flex-shrink-0">
                    <svg
                      className="w-6 h-6 text-accent-dark"
                      fill="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
                    </svg>
                  </div>
                  <div>
                    <h3 className="text-lg font-heading font-semibold text-primary mb-3">
                      {t('contact.whatsapp')}
                    </h3>
                    <div className="flex items-start gap-4">
                      <Image
                        src="/assets/images/contact/whatsapp-qr-code.jpg"
                        alt="WhatsApp QR Code"
                        width={110}
                        height={110}
                        className="rounded-lg border border-gray-200"
                        loading="lazy"
                      />
                      <div className="text-sm text-secondary space-y-1">
                        <p>{isZh ? '扫码添加微信/WhatsApp' : 'Scan to add on WhatsApp'}</p>
                        <a
                          href="https://wa.me/8619878599413"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-accent-dark hover:text-accent transition-colors font-medium"
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                          </svg>
                          {isZh ? '打开 WhatsApp' : 'Open WhatsApp'}
                        </a>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* ===== 右侧：表单 ===== */}
            <div>
              {submitStatus === 'success' ? (
                /* ---- 成功状态 ---- */
                <div className="bg-card-bg p-10 rounded-2xl text-center">
                  <div className="w-20 h-20 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-6">
                    <svg
                      className="w-10 h-10 text-green-500"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
                      />
                    </svg>
                  </div>
                  <h3 className="text-2xl font-heading font-bold text-primary mb-3">
                    {t('contact.successTitle')}
                  </h3>
                  <p className="text-secondary mb-8">
                    {t('contact.successMessage')}
                  </p>
                  <button
                    onClick={resetForm}
                    className="inline-flex items-center bg-primary text-white px-8 py-3 text-sm font-medium tracking-wider hover:bg-secondary transition-all duration-300 cursor-pointer rounded-full"
                  >
                    <svg
                      className="w-4 h-4 mr-2"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6"
                      />
                    </svg>
                    {t('contact.sendAnother')}
                  </button>
                </div>
              ) : (
                /* ---- 表单 ---- */
                <div className="bg-card-bg p-10 rounded-2xl">
                  <h3 className="text-2xl font-heading font-bold text-primary mb-2">
                    {t('contact.sendMessage')}
                  </h3>
                  <p className="text-sm text-secondary mb-6 flex items-center gap-1.5">
                    <svg
                      className="w-4 h-4 text-accent"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
                      />
                    </svg>
                    {t('contact.replyNotice')}
                  </p>

                  {submitStatus === 'error' && (
                    <div className="mb-6 p-4 bg-red-50 border border-red-200 text-red-800 rounded-xl text-sm">
                      {statusMessage || t('contact.errorMessage')}
                    </div>
                  )}

                  {isCustomizeRequest && (
                    <div className="mb-6 p-4 bg-accent/10 border border-accent/30 text-accent-dark rounded-xl">
                      <p className="font-medium text-sm">
                        {t('contact.customizeRequest')}
                      </p>
                    </div>
                  )}

                  <form onSubmit={handleSubmit} className="space-y-5" noValidate>
                    {/* 姓名 */}
                    <div>
                      <label htmlFor="name" className="block text-sm font-medium text-primary mb-1.5">
                        {t('contact.name')} <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="text"
                        id="name"
                        name="name"
                        value={formData.name}
                        onChange={handleChange}
                        onBlur={handleBlur}
                        className={`w-full px-4 py-3 bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-accent transition-smooth ${
                          errors.name ? 'border-red-400 ring-1 ring-red-100' : 'border-border'
                        }`}
                        placeholder={t('contact.name')}
                      />
                      {errors.name && (
                        <p className="mt-1 text-sm text-red-500">
                          {errors.name === 'Name is required' ? t('contact.nameRequired') : t('contact.nameTooShort')}
                        </p>
                      )}
                    </div>

                    {/* 邮箱 */}
                    <div>
                      <label htmlFor="email" className="block text-sm font-medium text-primary mb-1.5">
                        {t('contact.emailLabel')} <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="email"
                        id="email"
                        name="email"
                        value={formData.email}
                        onChange={handleChange}
                        onBlur={handleBlur}
                        className={`w-full px-4 py-3 bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-accent transition-smooth ${
                          errors.email ? 'border-red-400 ring-1 ring-red-100' : 'border-border'
                        }`}
                        placeholder="your@email.com"
                      />
                      {errors.email && (
                        <p className="mt-1 text-sm text-red-500">
                          {errors.email === 'Email is required' ? t('contact.emailRequired') : t('contact.emailInvalid')}
                        </p>
                      )}
                    </div>

                    {/* 电话 + 公司（双列） */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                      <div>
                        <label htmlFor="phone" className="block text-sm font-medium text-primary mb-1.5">
                          {t('contact.phoneLabel')}
                        </label>
                        <input
                          type="tel"
                          id="phone"
                          name="phone"
                          value={formData.phone}
                          onChange={handleChange}
                          className="w-full px-4 py-3 bg-white border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-accent transition-smooth"
                          placeholder="+86 138 0000 0000"
                        />
                      </div>
                      <div>
                        <label htmlFor="company" className="block text-sm font-medium text-primary mb-1.5">
                          {t('contact.company')}
                        </label>
                        <input
                          type="text"
                          id="company"
                          name="company"
                          value={formData.company}
                          onChange={handleChange}
                          className="w-full px-4 py-3 bg-white border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-accent transition-smooth"
                          placeholder={t('contact.company')}
                        />
                      </div>
                    </div>

                    {/* 咨询类型 - 下拉选择 */}
                    <div>
                      <label htmlFor="subjectSelect" className="block text-sm font-medium text-primary mb-1.5">
                        {t('contact.subject')}
                      </label>
                      <div className="relative">
                        <select
                          id="subjectSelect"
                          value={subjectKey}
                          onChange={handleSubjectChange}
                          className="w-full px-4 py-3 bg-white border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-accent transition-smooth appearance-none cursor-pointer text-secondary"
                        >
                          <option value="">{t('contact.subjectPlaceholder')}</option>
                          {subjectKeys.map((key) => (
                            <option key={key} value={key} className="text-primary">
                              {t(`contact.subjects.${key}`)}
                            </option>
                          ))}
                        </select>
                        <svg
                          className="absolute right-4 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none"
                          fill="none"
                          stroke="currentColor"
                          viewBox="0 0 24 24"
                        >
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                        </svg>
                      </div>
                    </div>

                    {/* 留言 */}
                    <div>
                      <label htmlFor="message" className="block text-sm font-medium text-primary mb-1.5">
                        {t('contact.message')} <span className="text-red-500">*</span>
                      </label>
                      <textarea
                        id="message"
                        name="message"
                        rows={5}
                        value={formData.message}
                        onChange={handleChange}
                        onBlur={handleBlur}
                        className={`w-full px-4 py-3 bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-accent transition-smooth resize-none ${
                          errors.message ? 'border-red-400 ring-1 ring-red-100' : 'border-border'
                        }`}
                        placeholder={t('contact.message')}
                      />
                      {errors.message && (
                        <p className="mt-1 text-sm text-red-500">
                          {errors.message === 'Message is required'
                            ? t('contact.messageRequired')
                            : t('contact.messageTooShort')}
                        </p>
                      )}
                    </div>

                    {/* 提交按钮 */}
                    <button
                      type="submit"
                      disabled={isSubmitting}
                      className={`w-full py-4 text-sm font-semibold tracking-wider transition-all duration-300 cursor-pointer rounded-full ${
                        isSubmitting
                          ? 'bg-gray-400 text-white cursor-not-allowed'
                          : 'bg-primary text-white hover:bg-secondary hover:shadow-lg hover:shadow-primary/25'
                      }`}
                    >
                      {isSubmitting ? (
                        <span className="inline-flex items-center gap-2">
                          <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white" />
                          {t('contact.sending')}
                        </span>
                      ) : (
                        t('contact.send')
                      )}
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

export default ContactPage;
