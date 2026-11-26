'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/lib/auth';
import { apiClient } from '@/lib/api';
import { useFormState, isEmail, hasErrors, type FieldErrors } from '@/lib/useFormState';
import AuthErrorBanner from '@/components/auth/AuthErrorBanner';
import TradeAuthShell from '@/components/auth/TradeAuthShell';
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
      } else {
        // HTTP 200 但 success:false（业务失败，未走异常），此前没有 else → 点了没反应。
        // 与 register/page.tsx 的错误分支同口径；后端 401 走 ApiError → catch，不经过这里。
        setErrors({ general: response.message || t('auth.loginFailed') });
      }
    } catch (error) {
      setErrors({ general: error instanceof Error ? error.message : t('auth.loginFailed') });
    } finally { setIsSubmitting(false); }
  };

  return (
    <TradeAuthShell
      eyebrow={t('auth.loginTitle')}
      title={t('auth.loginTitle')}
      description={t('auth.loginDescription')}
      subtitle={t('auth.loginSubtitle')}
    >
        <AuthErrorBanner message={errors.general} />
        <form onSubmit={handleSubmit} noValidate>
          <div className={`field${errors.email ? ' is-error' : ''}`}>
            <label htmlFor="email">{t('auth.email')}</label>
            <div className="field-control">
              <input type="email" id="email" name="email" value={values.email}
                onChange={handleChange} maxLength={LOGIN_EMAIL_MAX} autoComplete="email" disabled={isSubmitting}
                aria-invalid={!!errors.email}
                aria-describedby={errors.email ? 'email-error' : undefined}
                placeholder={t('auth.emailPlaceholder')} />
            </div>
            {errors.email ? <p id="email-error" className="hint" role="alert">{errors.email}</p> : null}
          </div>
          <div className={`field${errors.password ? ' is-error' : ''}`}>
            <label htmlFor="password">{t('auth.password')}</label>
            <div className="field-control">
              <input type={showPassword ? 'text' : 'password'} id="password" name="password" value={values.password}
                onChange={handleChange} autoComplete="current-password" disabled={isSubmitting}
                aria-invalid={!!errors.password}
                aria-describedby={errors.password ? 'password-error' : undefined}
                placeholder={t('auth.passwordPlaceholder')} />
              {/* 键盘可达：此前 tabIndex={-1} 使读屏/键盘用户无法触达显隐；文案此前硬编码中文（OP-36/OP-37）。 */}
              <button type="button" className="trade-login-reveal" onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? t('auth.hidePassword') : t('auth.showPassword')}
                aria-pressed={showPassword}>
                {showPassword ? t('auth.hidePassword') : t('auth.showPassword')}
              </button>
            </div>
            {errors.password ? <p id="password-error" className="hint" role="alert">{errors.password}</p> : null}
          </div>
          <button type="submit" className="btn-primary trade-login-submit" disabled={isSubmitting}>
            {isSubmitting ? t('auth.loggingIn') : t('auth.loginButton')}
          </button>
        </form>
        {/* OP-128：采购商门户定性为弱化/下线，注册入口已移除（2026-10）。
            /register 路由仍保留（SEO 已 noindex）；账号开通改由业务对接人邀请，
            管理员在 /admin/users 审核启用。 */}
    </TradeAuthShell>
  );
};

export default LoginPage;
