'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/lib/auth';
import { apiClient } from '@/lib/api';
import LanguageSwitcher from '@/components/LanguageSwitcher';
import { Lock, Envelope } from '@phosphor-icons/react';

interface FormErrors { email?: string; password?: string; general?: string; [key: string]: string | undefined; }

const LoginPage: React.FC = () => {
  const { t } = useTranslation();
  const router = useRouter();
  const { login } = useAuth();
  const [formData, setFormData] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState<FormErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [focused, setFocused] = useState<string | null>(null);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
    if (errors[name]) setErrors(prev => { const n = { ...prev }; delete n[name]; return n; });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ne: FormErrors = {};
    if (!formData.email) ne.email = t('auth.emailRequired');
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) ne.email = t('auth.emailInvalid'); // OP-54⑤：与 register 校验对齐
    if (!formData.password) ne.password = t('auth.passwordRequired');
    if (Object.keys(ne).length > 0) { setErrors(ne); return; }
    setIsSubmitting(true);
    setErrors({});
    try {
      const response = await apiClient.login(formData);
      if (response.success && response.data) {
        login(response.data.accessToken, response.data.user);
        router.push(response.data.user.role === 'ADMIN' ? '/admin' : '/');
      }
    } catch (error) {
      setErrors({ general: error instanceof Error ? error.message : t('auth.loginFailed') });
    } finally { setIsSubmitting(false); }
  };

  const inputClass = (name: string) => `w-full pl-10 pr-4 py-3 bg-white border rounded-2xl text-sm transition-all duration-200 outline-none
    ${errors[name] ? 'border-red-300 ring-2 ring-red-50' : focused === name ? 'border-zinc-300 ring-2 ring-zinc-50' : 'border-zinc-200'}
    ${isSubmitting ? 'opacity-50' : ''}`;

  return (
    <div className="min-h-[100dvh] flex bg-[#f9fafb]">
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

          {errors.general && (
            <div role="alert" className="mb-6 p-4 bg-red-50 border border-red-100 text-red-700 rounded-2xl text-sm">{errors.general}</div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div>
              <label htmlFor="email" className="block text-sm font-medium text-zinc-700 mb-2">{t('auth.email')}</label>
              <div className="relative">
                <Envelope className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400 rtl:left-auto rtl:right-3.5" weight="regular" />
                <input type="email" id="email" name="email" value={formData.email}
                  onChange={handleChange} autoComplete="email" disabled={isSubmitting}
                  aria-invalid={!!errors.email}
                  aria-describedby={errors.email ? 'email-error' : undefined}
                  onFocus={() => setFocused('email')} onBlur={() => setFocused(null)}
                  className={inputClass('email')} placeholder={t('auth.emailPlaceholder')} />
              </div>
              {errors.email && <p id="email-error" role="alert" className="mt-1.5 text-xs text-red-500">{errors.email}</p>}
            </div>

            <div>
              <label htmlFor="password" className="block text-sm font-medium text-zinc-700 mb-2">{t('auth.password')}</label>
              <div className="relative">
                <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400 rtl:left-auto rtl:right-3.5" weight="regular" />
                <input type={showPassword ? 'text' : 'password'} id="password" name="password" value={formData.password}
                  onChange={handleChange} autoComplete="current-password" disabled={isSubmitting}
                  aria-invalid={!!errors.password}
                  aria-describedby={errors.password ? 'password-error' : undefined}
                  onFocus={() => setFocused('password')} onBlur={() => setFocused(null)}
                  className={inputClass('password')} placeholder={t('auth.passwordPlaceholder')} />
                {/* 键盘可达：此前 tabIndex={-1} 使读屏/键盘用户无法触达显隐；文案此前硬编码中文（OP-36/OP-37）。 */}
                <button type="button" onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? t('auth.hidePassword') : t('auth.showPassword')}
                  aria-pressed={showPassword}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600 p-1 cursor-pointer rtl:right-auto rtl:left-3">
                  <span className="text-xs font-medium">{showPassword ? t('auth.hidePassword') : t('auth.showPassword')}</span>
                </button>
              </div>
              {errors.password && <p id="password-error" role="alert" className="mt-1.5 text-xs text-red-500">{errors.password}</p>}
            </div>

            <button type="submit" disabled={isSubmitting}
              className="w-full py-3.5 text-sm font-semibold tracking-wide rounded-2xl transition-all duration-300 active:scale-[0.98] cursor-pointer mt-2"
              style={{ background: isSubmitting ? '#a1a1aa' : '#18181b', color: '#fff' }}>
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
      <div className="hidden lg:flex lg:w-5/12 relative overflow-hidden" style={{ background: '#18181b' }}>
        <div className="absolute inset-0 opacity-30"
          style={{ backgroundImage: 'radial-gradient(circle at 30% 40%, rgba(255,255,255,0.08) 0%, transparent 60%), radial-gradient(circle at 70% 60%, rgba(255,255,255,0.05) 0%, transparent 50%)' }} />
        <div className="relative flex flex-col justify-center p-16 text-white">
          <p className="text-xs font-medium uppercase tracking-[0.25em] text-zinc-400 mb-8">Admin Console</p>
          <h2 className="text-4xl font-semibold tracking-tight leading-tight mb-4">KLEARVOY</h2>
          <p className="text-zinc-400 text-sm leading-relaxed max-w-xs">{t('auth.loginSubtitle')}</p>
        </div>
      </div>
    </div>
  );
};

export default LoginPage;
