'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { apiClient } from '@/lib/api';
import { trackEvent } from '@/lib/analytics';
import { useFormState, fieldClass, isEmail, hasErrors, type FieldErrors } from '@/lib/useFormState';
import AuthField from '@/components/auth/AuthField';
import AuthErrorBanner from '@/components/auth/AuthErrorBanner';
import AuthBrandPanel from '@/components/auth/AuthBrandPanel';
import LanguageSwitcher from '@/components/LanguageSwitcher';
import { Check } from '@/components/icons';
import { passwordExceedsBcryptLimit } from '@/lib/password-policy';

interface FormData { name: string; email: string; password: string; confirmPassword: string; phone: string; company: string; country: string; position: string; source: string; }

/** 与 RegisterRequest @Size、users 列长一致。电话不放进 maxLength，超长只报错。 */
const REGISTER_LIMITS = { name: 100, email: 255, phone: 20, company: 255, country: 100, position: 100 } as const;
const countries = ['China','Japan','South Korea','India','Vietnam','Thailand','Malaysia','Indonesia','Philippines','Singapore','Saudi Arabia','UAE','Turkey','United States','Canada','Mexico','Brazil','Colombia','Chile','United Kingdom','Germany','France','Italy','Spain','Netherlands','Poland','Russia','Australia','New Zealand','South Africa','Nigeria','Egypt'];
const positionKeys = ['buyer','procurement','designer','distributor','other'] as const;
const sourceKeys = ['cantonfair','google','referral','social','exhibition','other'] as const;

export default function RegisterPage() {
  const { t } = useTranslation();
  const { values: fd, errors: errs, setErrors, isSubmitting: sub, setIsSubmitting, handleChange: ch } = useFormState<FormData>({
    name:'',email:'',password:'',confirmPassword:'',phone:'',company:'',country:'',position:'',source:'',
  });
  const [ok, setOk] = useState(false);
  // 缺省按「要审核」展示。受理体不带 pendingReview（旧后端）时也走这条，避免把未知说成可以登录。
  const [pendingReview, setPendingReview] = useState(true);
  const [showPw, setShowPw] = useState(false);

  const validate = (): boolean => {
    const e: FieldErrors = {};
    const name = fd.name.trim();
    const email = fd.email.trim();
    const phone = fd.phone.trim();
    const company = fd.company.trim();
    const country = fd.country.trim();
    const position = fd.position.trim();
    if (!name) e.name = t('auth.nameRequired');
    else if (name.length > REGISTER_LIMITS.name) e.name = t('auth.errors.NAME_TOO_LONG');
    // 先 trim 再校验：全空白走必填，格式和 255 字上限都看去掉空白后的值。
    if (!email) e.email = t('auth.emailRequired');
    else if (!isEmail(email)) e.email = t('auth.emailInvalid');
    else if (email.length > REGISTER_LIMITS.email) e.email = t('auth.errors.EMAIL_TOO_LONG');
    if (!fd.password) e.password = t('auth.passwordRequired');
    // 最短 12 位与 RegisterRequest @Size(min = 12) 对齐。上限按 UTF-8 字节：
    // 约 25 个汉字就超过 BCrypt 的 72 字节，只数字符会放过去。
    else if (fd.password.length < 12) e.password = t('auth.passwordTooShort');
    else if (passwordExceedsBcryptLimit(fd.password)) e.password = t('auth.passwordTooLong');
    if (!fd.confirmPassword) e.confirmPassword = t('auth.confirmPasswordRequired');
    else if (fd.password !== fd.confirmPassword) e.confirmPassword = t('auth.passwordMismatch');
    if (!company) e.company = t('auth.companyRequired');
    else if (company.length > REGISTER_LIMITS.company) e.company = t('auth.errors.COMPANY_TOO_LONG');
    // 电话只报错、不截断。截短的号码是另一个号码，users.phone 仍是 varchar(20)。
    if (phone.length > REGISTER_LIMITS.phone) e.phone = t('auth.errors.PHONE_TOO_LONG');
    if (country.length > REGISTER_LIMITS.country) e.country = t('auth.errors.COUNTRY_TOO_LONG');
    if (position.length > REGISTER_LIMITS.position) e.position = t('auth.errors.POSITION_TOO_LONG');
    setErrors(e);
    return !hasErrors(e);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;
    setIsSubmitting(true);
    try {
      const resp = await apiClient.register({ name:fd.name.trim(), email:fd.email.trim(), password:fd.password, phone:fd.phone.trim()||undefined, company:fd.company.trim(), country:fd.country.trim()||undefined, position:fd.position.trim()||undefined, source:fd.source||undefined });
      if (resp.success) {
        // pendingReview 是当时的审核开关，新建和撞邮箱回同一个值。
        // 不要读 enabled：受理体里它固定是 false，审核关闭时也会如此。
        setPendingReview(resp.data?.pendingReview !== false);
        setOk(true);
        trackEvent({ action:'registration_complete', category:'conversion' });
      }
      else setErrors({ general: resp.message || t('auth.registerFailed') });
    } catch (err) { setErrors({ general: err instanceof Error ? err.message : t('auth.registerFailed') }); }
    finally { setIsSubmitting(false); }
  };

  /* 焦点样式改由 CSS 提供（`globals.css` 里 `main :is(input,select,textarea):focus-visible`
     的默认 2px 深灰环，对白底 3.87:1）。此前用 `focused` 状态加
     `border-zinc-300 ring-2 ring-zinc-50`，实测只有 **1.41:1**；更要紧的是它要求每个
     控件都挂上 onFocus/onBlur —— 下面那个 `select#source` 就漏了，**完全没有焦点态**
     （实测边框色不变、1.21:1）。改成 CSS 后漏挂不再可能。 */
  const ic = (name: string) => fieldClass(!!errs[name], { disabled: sub });

  if (ok) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[var(--surface)] p-6">
        {/* 提交成功是替换整块表单的 SPA 更新，不在 live region 里读屏就静默；
            role=status 让注册结果被主动播报（错误侧已有 role=alert）。 */}
        <div className="max-w-sm text-center" role="status">
          <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-full bg-[var(--success-soft)]">
            <Check size={32} className="text-[var(--success)]" />
          </div>
          <h2 className="mb-3 text-h2 text-ink">{t(pendingReview ? 'auth.approvalTitle' : 'auth.readyTitle')}</h2>
          <p className="mb-4 text-body-sm text-zinc-600">{t(pendingReview ? 'auth.approvalMessage' : 'auth.readyMessage')}</p>
          <div className={pendingReview
            ? 'bg-[var(--warning-soft)] border border-[color-mix(in_srgb,var(--warning)_30%,transparent)] rounded-2xl p-4 mb-6 text-start'
            : 'bg-[var(--success-soft)] border border-[color-mix(in_srgb,var(--success)_30%,transparent)] rounded-2xl p-4 mb-6 text-start'}>
            <p className={pendingReview ? 'text-sm text-[var(--warning)]' : 'text-sm text-[var(--success)]'}>{t(pendingReview ? 'auth.approvalNotice' : 'auth.readyNotice')}</p>
          </div>
          <Link href="/login" className="btn-primary">{t('nav.login')}</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh bg-white">
      <div className="relative flex flex-1 items-center justify-center px-6 py-12 lg:px-14">
        <div className="absolute end-6 top-6 lg:end-7 lg:top-6"><LanguageSwitcher variant="light" /></div>
        <div className="w-full max-w-lg pt-10">
          <div className="mb-8">
            <h1 className="text-h2 text-ink md:text-h2-lg">{t('auth.registerTitle')}</h1>
            <p className="mt-2 text-body-sm text-[var(--muted)]">{t('auth.registerDescription')}</p>
          </div>
          <AuthErrorBanner message={errs.general} />
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <AuthField id="name" label={t('auth.name')} req err={errs.name}><input type="text" id="name" name="name" value={fd.name} onChange={ch} maxLength={REGISTER_LIMITS.name} aria-invalid={!!errs.name} aria-describedby={errs.name ? 'name-error' : undefined} className={ic('name')} placeholder={t('auth.namePlaceholder')} disabled={sub} /></AuthField>
              <AuthField id="company" label={t('auth.company')} req err={errs.company}><input type="text" id="company" name="company" value={fd.company} onChange={ch} maxLength={REGISTER_LIMITS.company} aria-invalid={!!errs.company} aria-describedby={errs.company ? 'company-error' : undefined} className={ic('company')} placeholder={t('auth.companyPlaceholder')} disabled={sub} /></AuthField>
            </div>
            <AuthField id="email" label={t('auth.email')} req err={errs.email}><input type="email" id="email" name="email" value={fd.email} onChange={ch} maxLength={REGISTER_LIMITS.email} autoComplete="email" aria-invalid={!!errs.email} aria-describedby={errs.email ? 'email-error' : undefined} className={ic('email')} placeholder={t('auth.emailPlaceholder')} disabled={sub} /></AuthField>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <AuthField id="password" label={t('auth.password')} req err={errs.password}><div className="relative"><input type={showPw?'text':'password'} id="password" name="password" value={fd.password} onChange={ch} autoComplete="new-password" aria-invalid={!!errs.password} aria-describedby={errs.password ? 'password-error password-hint' : 'password-hint'} className={ic('password')} placeholder={t('auth.passwordPlaceholder')} disabled={sub} /><button type="button" onClick={()=>setShowPw(!showPw)} aria-label={showPw ? t('auth.hidePassword') : t('auth.showPassword')} aria-pressed={showPw} className="absolute end-3 top-1/2 -translate-y-1/2 text-xs font-medium text-zinc-500 hover:text-zinc-700 cursor-pointer">{showPw?t('auth.hidePassword'):t('auth.showPassword')}</button></div><p id="password-hint" className="mt-1.5 text-xs text-zinc-500">{t('auth.passwordHint')}</p></AuthField>
              <AuthField id="confirmPassword" label={t('auth.confirmPassword')} req err={errs.confirmPassword}><input type="password" id="confirmPassword" name="confirmPassword" value={fd.confirmPassword} onChange={ch} autoComplete="new-password" aria-invalid={!!errs.confirmPassword} aria-describedby={errs.confirmPassword ? 'confirmPassword-error' : undefined} className={ic('confirmPassword')} placeholder={t('auth.confirmPasswordPlaceholder')} disabled={sub} /></AuthField>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <AuthField id="country" label={t('auth.country')} err={errs.country}><input type="text" id="country" name="country" value={fd.country} onChange={ch} maxLength={REGISTER_LIMITS.country} list="country-list" autoComplete="country-name" aria-invalid={!!errs.country} aria-describedby={errs.country ? 'country-error' : undefined} className={ic('country')} placeholder={t('auth.countryPlaceholder')} disabled={sub} /><datalist id="country-list">{countries.map(c=><option key={c} value={c}/>)}</datalist></AuthField>
              <AuthField id="phone" label={t('contact.phoneLabel')} err={errs.phone}><input type="tel" id="phone" name="phone" value={fd.phone} onChange={ch} aria-invalid={!!errs.phone} aria-describedby={errs.phone ? 'phone-error' : undefined} className={ic('phone')} placeholder="+86 138 0000 0000" disabled={sub} /></AuthField>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <AuthField id="position" label={t('auth.position')} err={errs.position}><input type="text" id="position" name="position" value={fd.position} onChange={ch} maxLength={REGISTER_LIMITS.position} list="position-list" aria-invalid={!!errs.position} aria-describedby={errs.position ? 'position-error' : undefined} className={ic('position')} placeholder={t('auth.positionPlaceholder')} disabled={sub} /><datalist id="position-list">{positionKeys.map(k=><option key={k} value={t(`auth.positions.${k}`)}/>)}</datalist></AuthField>
              <AuthField id="source" label={t('auth.sourceChannel')}><select id="source" name="source" value={fd.source} onChange={ch} className={ic('source')} disabled={sub} style={{color:fd.source?'var(--ink)':'var(--muted)'}}><option value="">{t('auth.sourcePlaceholder')}</option>{sourceKeys.map(k=><option key={k} value={k}>{t(`auth.sources.${k}`)}</option>)}</select></AuthField>
            </div>
            <button type="submit" disabled={sub} className="btn-primary w-full mt-2 disabled:cursor-not-allowed disabled:opacity-60">{sub?t('auth.registering'):t('auth.registerButton')}</button>
          </form>
          {/* OP-39：privacyNotice 此前是不可点的死文本，现把"Privacy Policy"部分挂上 /privacy 链接 */}
          <p className="mt-4 text-xs text-zinc-500 text-center">
            {t('auth.privacyNotice')}{' '}
            <Link href="/privacy" className="underline hover:text-zinc-600">{t('footer.privacyPolicy')}</Link>
          </p>
          <p className="mt-6 text-center text-body-sm text-zinc-600">{t('auth.haveAccount')} <Link href="/login" className="font-medium text-ink hover:underline">{t('auth.loginNow')}</Link></p>
        </div>
      </div>
      <AuthBrandPanel eyebrow="Trade Account" title="KLEARVOY" subtitle={t('auth.registerSubtitle')} />
    </div>
  );
}
