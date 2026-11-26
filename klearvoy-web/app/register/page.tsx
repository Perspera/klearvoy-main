'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { apiClient } from '@/lib/api';
import { trackEvent } from '@/lib/analytics';
import { useFormState, isEmail, hasErrors, type FieldErrors } from '@/lib/useFormState';
import AuthErrorBanner from '@/components/auth/AuthErrorBanner';
import TradeAuthShell from '@/components/auth/TradeAuthShell';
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

  const shell = (children: React.ReactNode) => (
    <TradeAuthShell
      eyebrow={t('auth.registerTitle')}
      title={t('auth.registerTitle')}
      description={t('auth.registerDescription')}
      subtitle={t('auth.registerSubtitle')}
      align="start"
    >
      {children}
    </TradeAuthShell>
  );

  if (ok) {
    return shell(
      <div className="text-center" role="status">
        <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-full bg-[var(--success-soft)]">
          <Check size={32} className="text-[var(--success)]" />
        </div>
        <h3 className="mb-3 text-h3 text-ink">{t(pendingReview ? 'auth.approvalTitle' : 'auth.readyTitle')}</h3>
        <p className="mb-4 text-body-sm text-[var(--slate)]">{t(pendingReview ? 'auth.approvalMessage' : 'auth.readyMessage')}</p>
        <div className={pendingReview
          ? 'mb-6 rounded-2xl border border-[color-mix(in_srgb,var(--warning)_30%,transparent)] bg-[var(--warning-soft)] p-4 text-start'
          : 'mb-6 rounded-2xl border border-[color-mix(in_srgb,var(--success)_30%,transparent)] bg-[var(--success-soft)] p-4 text-start'}>
          <p className={pendingReview ? 'text-sm text-[var(--warning)]' : 'text-sm text-[var(--success)]'}>{t(pendingReview ? 'auth.approvalNotice' : 'auth.readyNotice')}</p>
        </div>
        <Link href="/login" className="btn-primary trade-login-submit">{t('nav.login')}</Link>
      </div>,
    );
  }

  const field = (id: string, label: string, err: string | undefined, control: React.ReactNode, opts?: { req?: boolean; note?: React.ReactNode }) => (
    <div className={`field${err ? ' is-error' : ''}`}>
      <label htmlFor={id}>
        {label}
        {opts?.req ? <span className="trade-login-req">*</span> : null}
      </label>
      <div className="field-control">{control}</div>
      {opts?.note}
      {err ? <p id={`${id}-error`} className="hint" role="alert">{err}</p> : null}
    </div>
  );

  return shell(
    <>
      <AuthErrorBanner message={errs.general} />
      <form onSubmit={handleSubmit} noValidate>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {field('name', t('auth.name'), errs.name, <input type="text" id="name" name="name" value={fd.name} onChange={ch} maxLength={REGISTER_LIMITS.name} aria-invalid={!!errs.name} aria-describedby={errs.name ? 'name-error' : undefined} placeholder={t('auth.namePlaceholder')} disabled={sub} />, { req: true })}
          {field('company', t('auth.company'), errs.company, <input type="text" id="company" name="company" value={fd.company} onChange={ch} maxLength={REGISTER_LIMITS.company} aria-invalid={!!errs.company} aria-describedby={errs.company ? 'company-error' : undefined} placeholder={t('auth.companyPlaceholder')} disabled={sub} />, { req: true })}
        </div>
        {field('email', t('auth.email'), errs.email, <input type="email" id="email" name="email" value={fd.email} onChange={ch} maxLength={REGISTER_LIMITS.email} autoComplete="email" aria-invalid={!!errs.email} aria-describedby={errs.email ? 'email-error' : undefined} placeholder={t('auth.emailPlaceholder')} disabled={sub} />, { req: true })}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {field('password', t('auth.password'), errs.password, <>
            <input type={showPw ? 'text' : 'password'} id="password" name="password" value={fd.password} onChange={ch} autoComplete="new-password" aria-invalid={!!errs.password} aria-describedby={errs.password ? 'password-error password-hint' : 'password-hint'} placeholder={t('auth.passwordPlaceholder')} disabled={sub} />
            <button type="button" className="trade-login-reveal" onClick={() => setShowPw(!showPw)} aria-label={showPw ? t('auth.hidePassword') : t('auth.showPassword')} aria-pressed={showPw}>{showPw ? t('auth.hidePassword') : t('auth.showPassword')}</button>
          </>, { req: true, note: <p id="password-hint" className="trade-login-note">{t('auth.passwordHint')}</p> })}
          {field('confirmPassword', t('auth.confirmPassword'), errs.confirmPassword, <input type="password" id="confirmPassword" name="confirmPassword" value={fd.confirmPassword} onChange={ch} autoComplete="new-password" aria-invalid={!!errs.confirmPassword} aria-describedby={errs.confirmPassword ? 'confirmPassword-error' : undefined} placeholder={t('auth.confirmPasswordPlaceholder')} disabled={sub} />, { req: true })}
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {field('country', t('auth.country'), errs.country, <>
            <input type="text" id="country" name="country" value={fd.country} onChange={ch} maxLength={REGISTER_LIMITS.country} list="country-list" autoComplete="country-name" aria-invalid={!!errs.country} aria-describedby={errs.country ? 'country-error' : undefined} placeholder={t('auth.countryPlaceholder')} disabled={sub} />
            <datalist id="country-list">{countries.map(c => <option key={c} value={c} />)}</datalist>
          </>)}
          {field('phone', t('contact.phoneLabel'), errs.phone, <input type="tel" id="phone" name="phone" value={fd.phone} onChange={ch} aria-invalid={!!errs.phone} aria-describedby={errs.phone ? 'phone-error' : undefined} placeholder="+86 138 0000 0000" disabled={sub} />)}
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {field('position', t('auth.position'), errs.position, <>
            <input type="text" id="position" name="position" value={fd.position} onChange={ch} maxLength={REGISTER_LIMITS.position} list="position-list" aria-invalid={!!errs.position} aria-describedby={errs.position ? 'position-error' : undefined} placeholder={t('auth.positionPlaceholder')} disabled={sub} />
            <datalist id="position-list">{positionKeys.map(k => <option key={k} value={t(`auth.positions.${k}`)} />)}</datalist>
          </>)}
          {field('source', t('auth.sourceChannel'), undefined, <select id="source" name="source" value={fd.source} onChange={ch} disabled={sub}><option value="">{t('auth.sourcePlaceholder')}</option>{sourceKeys.map(k => <option key={k} value={k}>{t(`auth.sources.${k}`)}</option>)}</select>)}
        </div>
        <button type="submit" disabled={sub} className="btn-primary trade-login-submit">{sub ? t('auth.registering') : t('auth.registerButton')}</button>
      </form>
      <p className="trade-login-links">
        {t('auth.privacyNotice')}{' '}
        <Link href="/privacy">{t('footer.privacyPolicy')}</Link>
      </p>
      <p className="trade-login-links">{t('auth.haveAccount')} <Link href="/login">{t('auth.loginNow')}</Link></p>
    </>,
  );
}
