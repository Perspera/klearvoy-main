'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { apiClient } from '@/lib/api';

interface FormData {
  name: string;
  email: string;
  password: string;
  confirmPassword: string;
  phone: string;
  company: string;
  country: string;
  position: string;
  source: string;
}

interface FormErrors {
  name?: string;
  email?: string;
  password?: string;
  confirmPassword?: string;
  phone?: string;
  company?: string;
  general?: string;
}

const countries = [
  'China', 'Japan', 'South Korea', 'India', 'Vietnam', 'Thailand', 'Malaysia',
  'Indonesia', 'Philippines', 'Singapore', 'Saudi Arabia', 'UAE', 'Turkey',
  'United States', 'Canada', 'Mexico', 'Brazil', 'Colombia', 'Chile',
  'United Kingdom', 'Germany', 'France', 'Italy', 'Spain', 'Netherlands',
  'Poland', 'Russia', 'Australia', 'New Zealand', 'South Africa', 'Nigeria', 'Egypt',
];

const positionKeys = ['buyer', 'procurement', 'designer', 'distributor', 'other'] as const;
const sourceKeys = ['cantonfair', 'google', 'referral', 'social', 'exhibition', 'other'] as const;

const RegisterPage: React.FC = () => {
  const { t } = useTranslation();

  const [formData, setFormData] = useState<FormData>({
    name: '', email: '', password: '', confirmPassword: '',
    phone: '', company: '', country: '', position: '', source: '',
  });
  const [errors, setErrors] = useState<FormErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (errors[name as keyof FormErrors]) {
      setErrors((prev) => ({ ...prev, [name]: undefined }));
    }
  };

  const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    let msg: string | undefined;
    switch (name) {
      case 'name': if (!value.trim()) msg = t('auth.nameRequired'); break;
      case 'email':
        if (!value.trim()) msg = t('auth.emailRequired');
        else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) msg = t('auth.emailInvalid') || '';
        break;
      case 'company': if (!value.trim()) msg = t('auth.companyRequired'); break;
      case 'password':
        if (!value) msg = t('auth.passwordRequired');
        else if (value.length < 6) msg = t('auth.passwordTooShort'); break;
      case 'confirmPassword':
        if (value !== formData.password) msg = t('auth.passwordMismatch') || ''; break;
      case 'phone':
        if (value.trim() && !/^[\d\s\-+()]{7,}$/.test(value.trim())) msg = t('auth.phoneInvalid') || ''; break;
    }
    setErrors((prev) => {
      const next = { ...prev };
      if (msg) next[name as keyof FormErrors] = msg;
      else delete next[name as keyof FormErrors];
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const newErrors: FormErrors = {};
    if (!formData.name.trim()) newErrors.name = t('auth.nameRequired');
    if (!formData.email.trim()) newErrors.email = t('auth.emailRequired');
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) newErrors.email = t('auth.emailInvalid') || '';
    if (!formData.password) newErrors.password = t('auth.passwordRequired');
    else if (formData.password.length < 6) newErrors.password = t('auth.passwordTooShort');
    if (!formData.confirmPassword) newErrors.confirmPassword = t('auth.confirmPasswordRequired') || '';
    else if (formData.password !== formData.confirmPassword) newErrors.confirmPassword = t('auth.passwordMismatch') || '';
    if (!formData.company.trim()) newErrors.company = t('auth.companyRequired');
    if (formData.phone && !/^[\d\s\-+()]{7,}$/.test(formData.phone.trim())) newErrors.phone = t('auth.phoneInvalid') || '';
    if (Object.keys(newErrors).length > 0) { setErrors(newErrors); return; }

    setIsSubmitting(true);
    try {
      const resp = await apiClient.register({
        name: formData.name.trim(),
        email: formData.email.trim(),
        password: formData.password,
        phone: formData.phone.trim() || undefined,
        company: formData.company.trim(),
      });
      if (resp.success) setIsSuccess(true);
      else setErrors({ general: resp.message || t('auth.registerFailed') });
    } catch (error) {
      setErrors({ general: error instanceof Error ? error.message : t('auth.registerFailed') });
    } finally { setIsSubmitting(false); }
  };

  // ---- 成功提交 ----
  if (isSuccess) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-6">
        <div className="max-w-sm w-full text-center">
          <div className="w-20 h-20 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-6">
            <svg className="w-10 h-10 text-green-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
          </div>
          <h2 className="text-2xl font-heading font-bold text-primary mb-3">{t('auth.approvalTitle')}</h2>
          <p className="text-secondary mb-6">{t('auth.approvalMessage')}</p>
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 mb-6 text-left">
            <p className="text-sm text-amber-800">{t('auth.approvalNotice')}</p>
          </div>
          <Link href="/login" className="inline-flex items-center bg-primary text-white px-10 py-4 text-sm font-semibold tracking-wider hover:bg-secondary transition-all duration-300 cursor-pointer rounded-full">
            {t('nav.login')}
            <svg className="ml-2 w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 8l4 4m0 0l-4 4m4-4H3" />
            </svg>
          </Link>
        </div>
      </div>
    );
  }

  // ---- 注册表单 ----
  return (
    <div className="min-h-screen bg-background flex">
      {/* 左侧表单 */}
      <div className="flex-1 flex items-center justify-center p-6 lg:p-12">
        <div className="w-full max-w-md lg:max-w-lg">
          <div className="mb-6">
            <h2 className="text-3xl font-heading font-bold text-primary mb-1">{t('auth.registerTitle')}</h2>
            <p className="text-secondary text-sm">{t('auth.registerDescription')}</p>
          </div>

          {errors.general && (
            <div className="mb-6 p-4 bg-red-50 border border-red-200 text-red-800 rounded-xl text-sm">{errors.general}</div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
            {/* 姓名 + 公司（双列） */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-primary mb-1">
                  {t('auth.name')} <span className="text-red-500">*</span>
                </label>
                <input type="text" name="name" value={formData.name} onChange={handleChange} onBlur={handleBlur}
                  className={`w-full px-3.5 py-2.5 bg-white border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-accent transition-smooth ${errors.name ? 'border-red-400' : 'border-border'}`}
                  placeholder={t('auth.namePlaceholder')} />
                {errors.name && <p className="mt-0.5 text-xs text-red-500">{errors.name}</p>}
              </div>
              <div>
                <label className="block text-xs font-medium text-primary mb-1">
                  {t('auth.company')} <span className="text-red-500">*</span>
                </label>
                <input type="text" name="company" value={formData.company} onChange={handleChange} onBlur={handleBlur}
                  className={`w-full px-3.5 py-2.5 bg-white border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-accent transition-smooth ${errors.company ? 'border-red-400' : 'border-border'}`}
                  placeholder={t('auth.companyPlaceholder')} />
                {errors.company && <p className="mt-0.5 text-xs text-red-500">{errors.company}</p>}
              </div>
            </div>

            {/* 邮箱 */}
            <div>
              <label className="block text-xs font-medium text-primary mb-1">
                {t('auth.email')} <span className="text-red-500">*</span>
              </label>
              <input type="email" name="email" value={formData.email} onChange={handleChange} onBlur={handleBlur} autoComplete="email"
                className={`w-full px-3.5 py-2.5 bg-white border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-accent transition-smooth ${errors.email ? 'border-red-400' : 'border-border'}`}
                placeholder={t('auth.emailPlaceholder')} />
              {errors.email && <p className="mt-0.5 text-xs text-red-500">{errors.email}</p>}
            </div>

            {/* 密码 + 确认密码（双列） */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-primary mb-1">
                  {t('auth.password')} <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <input type={showPassword ? 'text' : 'password'} name="password" value={formData.password}
                    onChange={handleChange} onBlur={handleBlur} autoComplete="new-password"
                    className={`w-full px-3.5 py-2.5 bg-white border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-accent transition-smooth pr-10 ${errors.password ? 'border-red-400' : 'border-border'}`}
                    placeholder={t('auth.passwordPlaceholder')} />
                  <button type="button" onClick={() => setShowPassword(!showPassword)} tabIndex={-1}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer p-1">
                    {showPassword ? (
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" /></svg>
                    ) : (
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" /></svg>
                    )}
                  </button>
                </div>
                {errors.password && <p className="mt-0.5 text-xs text-red-500">{errors.password}</p>}
              </div>
              <div>
                <label className="block text-xs font-medium text-primary mb-1">
                  {t('auth.confirmPassword')} <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <input type={showConfirmPassword ? 'text' : 'password'} name="confirmPassword" value={formData.confirmPassword}
                    onChange={handleChange} onBlur={handleBlur} autoComplete="new-password"
                    className={`w-full px-3.5 py-2.5 bg-white border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-accent transition-smooth pr-10 ${errors.confirmPassword ? 'border-red-400' : 'border-border'}`}
                    placeholder={t('auth.confirmPasswordPlaceholder')} />
                  <button type="button" onClick={() => setShowConfirmPassword(!showConfirmPassword)} tabIndex={-1}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer p-1">
                    {showConfirmPassword ? (
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" /></svg>
                    ) : (
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" /></svg>
                    )}
                  </button>
                </div>
                {errors.confirmPassword && <p className="mt-0.5 text-xs text-red-500">{errors.confirmPassword}</p>}
              </div>
            </div>

            {/* 国家 + 手机（双列） */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-primary mb-1">{t('auth.country')}</label>
                <select name="country" value={formData.country} onChange={handleChange}
                  className="w-full px-3.5 py-2.5 bg-white border border-border rounded-lg text-sm text-secondary focus:outline-none focus:ring-2 focus:ring-accent transition-smooth">
                  <option value="">{t('auth.countryPlaceholder')}</option>
                  {countries.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-primary mb-1">{t('auth.phoneLabel')}</label>
                <input type="tel" name="phone" value={formData.phone} onChange={handleChange} onBlur={handleBlur}
                  className={`w-full px-3.5 py-2.5 bg-white border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-accent transition-smooth ${errors.phone ? 'border-red-400' : 'border-border'}`}
                  placeholder="+86 138 0000 0000" />
                {errors.phone && <p className="mt-0.5 text-xs text-red-500">{errors.phone}</p>}
              </div>
            </div>

            {/* 职位 + 了解渠道（双列） */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-primary mb-1">{t('auth.position')}</label>
                <select name="position" value={formData.position} onChange={handleChange}
                  className="w-full px-3.5 py-2.5 bg-white border border-border rounded-lg text-sm text-secondary focus:outline-none focus:ring-2 focus:ring-accent transition-smooth">
                  <option value="">{t('auth.positionPlaceholder')}</option>
                  {positionKeys.map((k) => <option key={k} value={k}>{t(`auth.positions.${k}`)}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-primary mb-1">{t('auth.sourceChannel')}</label>
                <select name="source" value={formData.source} onChange={handleChange}
                  className="w-full px-3.5 py-2.5 bg-white border border-border rounded-lg text-sm text-secondary focus:outline-none focus:ring-2 focus:ring-accent transition-smooth">
                  <option value="">{t('auth.sourcePlaceholder')}</option>
                  {sourceKeys.map((k) => <option key={k} value={k}>{t(`auth.sources.${k}`)}</option>)}
                </select>
              </div>
            </div>

            {/* 提交按钮 */}
            <button type="submit" disabled={isSubmitting}
              className={`w-full py-3.5 text-sm font-semibold tracking-wider transition-all duration-300 cursor-pointer rounded-full mt-2 ${
                isSubmitting ? 'bg-gray-400 text-white cursor-not-allowed' : 'bg-primary text-white hover:bg-secondary hover:shadow-lg hover:shadow-primary/25'
              }`}>
              {isSubmitting ? (
                <span className="inline-flex items-center gap-2"><div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white" />{t('auth.registering')}</span>
              ) : t('auth.registerButton')}
            </button>
          </form>

          <p className="mt-4 text-xs text-gray-400 text-center">{t('auth.privacyNotice')}</p>

          {/* WhatsApp 快速通道 */}
          <div className="mt-5 p-4 bg-green-50 border border-green-200 rounded-xl text-center">
            <p className="text-sm text-green-800 mb-2">{t('auth.whatsappContact')}</p>
            <a href="https://wa.me/8619878599413" target="_blank" rel="noopener noreferrer"
              className="inline-flex items-center gap-2 bg-green-600 text-white px-5 py-2 text-sm font-medium rounded-full hover:bg-green-700 transition-colors cursor-pointer">
              <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51a6.87 6.87 0 00-.57-.01c-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" /></svg>
              {t('auth.openWhatsapp')}
            </a>
          </div>

          <div className="mt-6 text-center">
            <p className="text-secondary text-sm">
              {t('auth.haveAccount')}{' '}
              <Link href="/login" className="text-accent-dark hover:underline font-medium">{t('auth.loginNow')}</Link>
            </p>
          </div>
        </div>
      </div>

      {/* 右侧品牌区 */}
      <div className="hidden lg:flex lg:w-1/2 relative">
        <Image src="/assets/images/hero/home-banner-bg.png" alt="Register" fill className="object-cover" priority sizes="50vw" />
        <div className="absolute inset-0 bg-primary/85 flex items-center justify-center p-12">
          <div className="text-white max-w-sm">
            <h1 className="text-5xl font-heading font-bold mb-3 tracking-widest">KLEARVOY</h1>
            <p className="text-lg opacity-90 mb-10">{t('auth.registerSubtitle')}</p>

            {/* 外贸价值点 */}
            <div className="space-y-5 mb-10">
              {[
                { icon: 'M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z', text: t('auth.benefit1') },
                { icon: 'M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4', text: t('auth.benefit2') },
                { icon: 'M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z', text: t('auth.benefit3') },
              ].map((item, i) => (
                <div key={i} className="flex items-center gap-3">
                  <div className="w-6 h-6 bg-accent/20 rounded-full flex items-center justify-center flex-shrink-0">
                    <svg className="w-3.5 h-3.5 text-accent" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={item.icon} />
                    </svg>
                  </div>
                  <span className="text-white/85 text-sm">{item.text}</span>
                </div>
              ))}
            </div>

          </div>
        </div>
      </div>
    </div>
  );
};

export default RegisterPage;
