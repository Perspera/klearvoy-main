'use client';

import React, { useState } from 'react';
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
import { passwordExceedsBcryptLimit } from '@/lib/password-policy';

/** 与 LoginRequest @Size(max=255)、users.email 一致。密码不设 maxLength：超 72 字节已有提交前检查，截断会改掉口令。 */
const LOGIN_EMAIL_MAX = 255;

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
    const email = values.email.trim();
    if (!email) ne.email = t('auth.emailRequired');
    else if (!isEmail(email)) ne.email = t('auth.emailInvalid'); // OP-54⑤：与 register 校验对齐
    else if (email.length > LOGIN_EMAIL_MAX) ne.email = t('auth.errors.EMAIL_TOO_LONG');
    if (!values.password) ne.password = t('auth.passwordRequired');
    // 约 25 个汉字就超过 BCrypt 的 72 字节。这里只提前提示；绕过页面直接打接口时，
    // 服务端仍会在 authenticate() 之前按错误口令拒绝，不能靠这段校验代替。
    else if (passwordExceedsBcryptLimit(values.password)) ne.password = t('auth.passwordTooLong');
    if (hasErrors(ne)) { setErrors(ne); return; }
    setIsSubmitting(true);
    setErrors({});
    try {
      const response = await apiClient.login({ ...values, email });
      if (response.success && response.data) {
        /* OP-125：生产（Cookie 认证）下后端不回传 `accessToken`，这里读到的是 `undefined`。
           不能把 `undefined` 传进 `login()` —— `isLocalAuthMode()` 为真时会把它写进
           localStorage，`checkAuthInternal` 随后把 `authUser` 当有效会话恢复，结果是一个
           「有 user、没 token」的伪登录态，每个请求都 401。故显式用 `?? null` 归一到 null。 */
        login(response.data.accessToken ?? null, response.data.user);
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
    <div className="grid min-h-dvh grid-cols-1 bg-white lg:grid-cols-2">
      {/* Left — form */}
      <div className="relative flex items-center justify-center px-6 py-12 lg:px-14">
        <div className="absolute end-6 top-6 lg:end-7 lg:top-6">
          <LanguageSwitcher variant="light" />
        </div>
        <div className="w-full max-w-md pt-10">
          <div className="mb-10">
            <h1 className="text-3xl font-semibold tracking-tight text-ink">{t('auth.loginTitle')}</h1>
            <p className="mt-2 text-sm text-[var(--muted)]">{t('auth.loginDescription')}</p>
          </div>

          <AuthErrorBanner message={errors.general} />

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <AuthField id="email" label={t('auth.email')} err={errors.email}>
              <div className="relative">
                <Envelope size={16} className="absolute start-3.5 top-1/2 -translate-y-1/2 text-zinc-500" />
                <input type="email" id="email" name="email" value={values.email}
                  onChange={handleChange} maxLength={LOGIN_EMAIL_MAX} autoComplete="email" disabled={isSubmitting}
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
              className="btn-primary mt-2 w-full disabled:cursor-not-allowed disabled:opacity-60">
              {isSubmitting ? t('auth.loggingIn') : t('auth.loginButton')}
            </button>
          </form>

          {/* OP-128：采购商门户定性为弱化/下线，注册入口已移除（2026-10）。
              /register 路由仍保留（SEO 已 noindex）；账号开通改由业务对接人邀请，
              管理员在 /admin/users 审核启用。 */}
        </div>
      </div>

      {/* Right — brand panel (50% on desktop) */}
      <AuthBrandPanel variant="celadon" eyebrow={t('auth.loginTitle')} title="KLEARVOY" subtitle={t('auth.loginSubtitle')} />
    </div>
  );
};

export default LoginPage;
