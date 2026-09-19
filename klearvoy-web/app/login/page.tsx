'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/lib/auth';
import { apiClient } from '@/lib/api';
import { useFormState, fieldClass, isEmail, hasErrors, type FieldErrors } from '@/lib/useFormState';
import AuthField from '@/components/auth/AuthField';
import AuthErrorBanner from '@/components/auth/AuthErrorBanner';
import AuthBrandPanel from '@/components/auth/AuthBrandPanel';
import LanguageSwitcher from '@/components/LanguageSwitcher';
import { Envelope, Lock } from '@/components/icons';

const LoginPage: React.FC = () => {
  const { t } = useTranslation();
  const router = useRouter();
  const { login } = useAuth();
  const { values, errors, setErrors, isSubmitting, setIsSubmitting, handleChange } = useFormState({
    email: '',
    password: '',
  });
  const [showPassword, setShowPassword] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ne: FieldErrors = {};
    if (!values.email) ne.email = t('auth.emailRequired');
    else if (!isEmail(values.email)) ne.email = t('auth.emailInvalid'); // OP-54⑤：与 register 校验对齐
    if (!values.password) ne.password = t('auth.passwordRequired');
    if (hasErrors(ne)) { setErrors(ne); return; }
    setIsSubmitting(true);
    setErrors({});
    try {
      const response = await apiClient.login(values);
      if (response.success && response.data) {
        login(response.data.accessToken, response.data.user);
        router.push(response.data.user.role === 'ADMIN' ? '/admin' : '/');
      }
    } catch (error) {
      setErrors({ general: error instanceof Error ? error.message : t('auth.loginFailed') });
    } finally { setIsSubmitting(false); }
  };

  /* 焦点样式改由 CSS 提供（`globals.css` 里 `main :is(input,select,textarea):focus-visible`
     的默认 2px 深灰环，对白底 3.87:1）。此前这里用 `focused` 状态加
     `border-zinc-300 ring-2 ring-zinc-50`，实测只有 **1.41:1**（ring-zinc-50 在白底上
     等于没有）；而且状态驱动还要每个输入框记得挂 onFocus/onBlur——register 的 select
     就漏了，结果完全没有焦点态。 */
  const inputClass = (name: string) =>
    fieldClass(!!errors[name], { disabled: isSubmitting, extra: 'ps-10 pe-4' });

  return (
    <div className="min-h-dvh flex bg-[#f9fafb]">
      {/* Left — form */}
      <div className="flex-1 flex items-center justify-center p-6 lg:p-12">
        <div className="w-full max-w-md">
          <div className="flex justify-end mb-6">
            <LanguageSwitcher variant="light" />
          </div>

          <div className="mb-10">
            <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">{t('auth.loginTitle')}</h1>
            <p className="text-sm text-zinc-500 mt-2">{t('auth.loginDescription')}</p>
          </div>

          <AuthErrorBanner message={errors.general} />

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <AuthField id="email" label={t('auth.email')} err={errors.email}>
              <div className="relative">
                <Envelope size={16} className="absolute start-3.5 top-1/2 -translate-y-1/2 text-zinc-500" />
                <input type="email" id="email" name="email" value={values.email}
                  onChange={handleChange} autoComplete="email" disabled={isSubmitting}
                  aria-invalid={!!errors.email}
                  aria-describedby={errors.email ? 'email-error' : undefined}
                  className={inputClass('email')} placeholder={t('auth.emailPlaceholder')} />
              </div>
            </AuthField>

            <AuthField id="password" label={t('auth.password')} err={errors.password}>
              <div className="relative">
                <Lock size={16} className="absolute start-3.5 top-1/2 -translate-y-1/2 text-zinc-500" />
                <input type={showPassword ? 'text' : 'password'} id="password" name="password" value={values.password}
                  onChange={handleChange} autoComplete="current-password" disabled={isSubmitting}
                  aria-invalid={!!errors.password}
                  aria-describedby={errors.password ? 'password-error' : undefined}
                  className={inputClass('password')} placeholder={t('auth.passwordPlaceholder')} />
                {/* 键盘可达：此前 tabIndex={-1} 使读屏/键盘用户无法触达显隐；文案此前硬编码中文（OP-36/OP-37）。 */}
                <button type="button" onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? t('auth.hidePassword') : t('auth.showPassword')}
                  aria-pressed={showPassword}
                  className="absolute end-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-700 p-1 cursor-pointer">
                  <span className="text-xs font-medium">{showPassword ? t('auth.hidePassword') : t('auth.showPassword')}</span>
                </button>
              </div>
            </AuthField>

            <button type="submit" disabled={isSubmitting}
              className="btn-primary w-full mt-2 disabled:cursor-not-allowed disabled:opacity-60">
              {isSubmitting ? t('auth.loggingIn') : t('auth.loginButton')}
            </button>
          </form>

          <div className="mt-8 text-center">
            <p className="text-sm text-zinc-500">{t('auth.noAccount')}{' '}
              <Link href="/register" className="text-zinc-900 font-medium hover:underline">{t('auth.registerNow')}</Link>
            </p>
          </div>
        </div>
      </div>

      {/* Right — brand panel (50% on desktop) */}
      <AuthBrandPanel eyebrow="Admin Console" title="KLEARVOY" subtitle={t('auth.loginSubtitle')} />
    </div>
  );
};

export default LoginPage;
