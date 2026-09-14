'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { apiClient } from '@/lib/api';
import { trackEvent } from '@/lib/analytics';
import LanguageSwitcher from '@/components/LanguageSwitcher';

interface FormData { name: string; email: string; password: string; confirmPassword: string; phone: string; company: string; country: string; position: string; source: string; }
interface FormErrors { [key: string]: string | undefined; general?: string; }
const countries = ['China','Japan','South Korea','India','Vietnam','Thailand','Malaysia','Indonesia','Philippines','Singapore','Saudi Arabia','UAE','Turkey','United States','Canada','Mexico','Brazil','Colombia','Chile','United Kingdom','Germany','France','Italy','Spain','Netherlands','Poland','Russia','Australia','New Zealand','South Africa','Nigeria','Egypt'];
const positionKeys = ['buyer','procurement','designer','distributor','other'] as const;
const sourceKeys = ['cantonfair','google','referral','social','exhibition','other'] as const;

export default function RegisterPage() {
  const { t } = useTranslation();
  const [fd, setFd] = useState<FormData>({ name:'',email:'',password:'',confirmPassword:'',phone:'',company:'',country:'',position:'',source:'' });
  const [errs, setErrs] = useState<FormErrors>({});
  const [sub, setSub] = useState(false);
  const [ok, setOk] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const [focused, setFocused] = useState<string | null>(null);

  const ch = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFd(prev => ({ ...prev, [name]: value }));
    if (errs[name]) setErrs(prev => { const n = { ...prev }; delete n[name]; return n; });
  };

  const validate = (): boolean => {
    const e: FormErrors = {};
    if (!fd.name.trim()) e.name = t('auth.nameRequired');
    if (!fd.email.trim()) e.email = t('auth.emailRequired');
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fd.email)) e.email = t('auth.emailInvalid');
    if (!fd.password) e.password = t('auth.passwordRequired');
    else if (fd.password.length < 6) e.password = t('auth.passwordTooShort');
    if (!fd.confirmPassword) e.confirmPassword = t('auth.confirmPasswordRequired');
    else if (fd.password !== fd.confirmPassword) e.confirmPassword = t('auth.passwordMismatch');
    if (!fd.company.trim()) e.company = t('auth.companyRequired');
    setErrs(e);
    return Object.keys(e).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;
    setSub(true);
    try {
      const resp = await apiClient.register({ name:fd.name.trim(), email:fd.email.trim(), password:fd.password, phone:fd.phone.trim()||undefined, company:fd.company.trim(), country:fd.country.trim()||undefined, position:fd.position.trim()||undefined, source:fd.source||undefined });
      if (resp.success) { setOk(true); trackEvent({ action:'registration_complete', category:'conversion' }); }
      else setErrs({ general: resp.message || t('auth.registerFailed') });
    } catch (err) { setErrs({ general: err instanceof Error ? err.message : t('auth.registerFailed') }); }
    finally { setSub(false); }
  };

  const ic = (name: string) => `w-full px-4 py-3 bg-white border rounded-2xl text-sm transition-all duration-200 outline-none
    ${errs[name] ? 'border-red-300 ring-2 ring-red-50' : focused === name ? 'border-zinc-300 ring-2 ring-zinc-50' : 'border-zinc-200'} ${sub ? 'opacity-50' : ''}`;

  if (ok) {
    return (
      <div className="min-h-[100dvh] flex items-center justify-center bg-[#f9fafb] p-6">
        <div className="max-w-sm text-center">
          <div className="w-16 h-16 bg-emerald-50 rounded-full flex items-center justify-center mx-auto mb-6">
            <svg className="w-8 h-8 text-emerald-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
          </div>
          <h2 className="text-2xl font-semibold tracking-tight text-zinc-900 mb-3">{t('auth.approvalTitle')}</h2>
          <p className="text-zinc-500 text-sm mb-4">{t('auth.approvalMessage')}</p>
          <div className="bg-amber-50 border border-amber-100 rounded-2xl p-4 mb-6 text-left">
            <p className="text-sm text-amber-700">{t('auth.approvalNotice')}</p>
          </div>
          <Link href="/login" className="inline-flex items-center bg-zinc-900 text-white px-8 py-3.5 text-sm font-semibold rounded-2xl hover:bg-zinc-800 transition-all active:scale-[0.98]">{t('nav.login')}</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] flex bg-[#f9fafb]">
      <div className="flex-1 flex items-center justify-center p-6 lg:p-12">
        <div className="w-full max-w-lg">
          <div className="flex justify-end mb-4"><LanguageSwitcher variant="light" /></div>
          <div className="mb-8">
            <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">{t('auth.registerTitle')}</h1>
            <p className="text-sm text-zinc-500 mt-2">{t('auth.registerDescription')}</p>
          </div>
          {errs.general && <div role="alert" className="mb-6 p-4 bg-red-50 border border-red-100 text-red-700 rounded-2xl text-sm">{errs.general}</div>}
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field id="name" label={t('auth.name')} req err={errs.name}><input type="text" id="name" name="name" value={fd.name} onChange={ch} aria-invalid={!!errs.name} aria-describedby={errs.name ? 'name-error' : undefined} className={ic('name')} placeholder={t('auth.namePlaceholder')} disabled={sub} onFocus={()=>setFocused('name')} onBlur={()=>setFocused(null)} /></Field>
              <Field id="company" label={t('auth.company')} req err={errs.company}><input type="text" id="company" name="company" value={fd.company} onChange={ch} aria-invalid={!!errs.company} aria-describedby={errs.company ? 'company-error' : undefined} className={ic('company')} placeholder={t('auth.companyPlaceholder')} disabled={sub} onFocus={()=>setFocused('company')} onBlur={()=>setFocused(null)} /></Field>
            </div>
            <Field id="email" label={t('auth.email')} req err={errs.email}><input type="email" id="email" name="email" value={fd.email} onChange={ch} autoComplete="email" aria-invalid={!!errs.email} aria-describedby={errs.email ? 'email-error' : undefined} className={ic('email')} placeholder={t('auth.emailPlaceholder')} disabled={sub} onFocus={()=>setFocused('email')} onBlur={()=>setFocused(null)} /></Field>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field id="password" label={t('auth.password')} req err={errs.password}><div className="relative"><input type={showPw?'text':'password'} id="password" name="password" value={fd.password} onChange={ch} autoComplete="new-password" aria-invalid={!!errs.password} aria-describedby={errs.password ? 'password-error' : undefined} className={ic('password')} placeholder={t('auth.passwordPlaceholder')} disabled={sub} onFocus={()=>setFocused('password')} onBlur={()=>setFocused(null)} /><button type="button" onClick={()=>setShowPw(!showPw)} aria-label={showPw ? t('auth.hidePassword') : t('auth.showPassword')} aria-pressed={showPw} className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-zinc-400 hover:text-zinc-600 cursor-pointer rtl:right-auto rtl:left-3">{showPw?t('auth.hidePassword'):t('auth.showPassword')}</button></div></Field>
              <Field id="confirmPassword" label={t('auth.confirmPassword')} req err={errs.confirmPassword}><input type="password" id="confirmPassword" name="confirmPassword" value={fd.confirmPassword} onChange={ch} autoComplete="new-password" aria-invalid={!!errs.confirmPassword} aria-describedby={errs.confirmPassword ? 'confirmPassword-error' : undefined} className={ic('confirmPassword')} placeholder={t('auth.confirmPasswordPlaceholder')} disabled={sub} onFocus={()=>setFocused('confirmPassword')} onBlur={()=>setFocused(null)} /></Field>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field id="country" label={t('auth.country')} err={null}><input type="text" id="country" name="country" value={fd.country} onChange={ch} list="country-list" autoComplete="country-name" className={ic('country')} placeholder={t('auth.countryPlaceholder')} disabled={sub} onFocus={()=>setFocused('country')} onBlur={()=>setFocused(null)} /><datalist id="country-list">{countries.map(c=><option key={c} value={c}/>)}</datalist></Field>
              <Field id="phone" label={t('contact.phoneLabel')} err={errs.phone}><input type="tel" id="phone" name="phone" value={fd.phone} onChange={ch} aria-invalid={!!errs.phone} aria-describedby={errs.phone ? 'phone-error' : undefined} className={ic('phone')} placeholder="+86 138 0000 0000" disabled={sub} onFocus={()=>setFocused('phone')} onBlur={()=>setFocused(null)} /></Field>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field id="position" label={t('auth.position')} err={null}><input type="text" id="position" name="position" value={fd.position} onChange={ch} list="position-list" className={ic('position')} placeholder={t('auth.positionPlaceholder')} disabled={sub} onFocus={()=>setFocused('position')} onBlur={()=>setFocused(null)} /><datalist id="position-list">{positionKeys.map(k=><option key={k} value={t(`auth.positions.${k}`)}/>)}</datalist></Field>
              <Field id="source" label={t('auth.sourceChannel')} err={null}><select id="source" name="source" value={fd.source} onChange={ch} className={ic('source')} disabled={sub} style={{color:fd.source?'var(--admin-text)':'var(--admin-text-muted)'}}><option value="">{t('auth.sourcePlaceholder')}</option>{sourceKeys.map(k=><option key={k} value={k}>{t(`auth.sources.${k}`)}</option>)}</select></Field>
            </div>
            <button type="submit" disabled={sub} className="w-full py-3.5 text-sm font-semibold rounded-2xl transition-all duration-300 active:scale-[0.98] cursor-pointer mt-2" style={{background:sub?'#a1a1aa':'#18181b',color:'#fff'}}>{sub?t('auth.registering'):t('auth.registerButton')}</button>
          </form>
          {/* OP-39：privacyNotice 此前是不可点的死文本，现把"Privacy Policy"部分挂上 /privacy 链接 */}
          <p className="mt-4 text-xs text-zinc-400 text-center">
            {t('auth.privacyNotice')}{' '}
            <Link href="/privacy" className="underline hover:text-zinc-600">{t('footer.privacyPolicy')}</Link>
          </p>
          <p className="mt-6 text-center text-sm text-zinc-500">{t('auth.haveAccount')} <Link href="/login" className="text-zinc-900 font-medium hover:underline">{t('auth.loginNow')}</Link></p>
        </div>
      </div>
      <div className="hidden lg:flex lg:w-5/12 relative overflow-hidden" style={{background:'#18181b'}}>
        <div className="absolute inset-0 opacity-30" style={{backgroundImage:'radial-gradient(circle at 30% 40%, rgba(255,255,255,0.08) 0%, transparent 60%), radial-gradient(circle at 70% 60%, rgba(255,255,255,0.05) 0%, transparent 50%)'}} />
        <div className="relative flex flex-col justify-center p-16 text-white">
          <p className="text-xs font-medium uppercase tracking-[0.25em] text-zinc-400 mb-8">Trade Account</p>
          <h2 className="text-4xl font-semibold tracking-tight leading-tight mb-4">KLEARVOY</h2>
          <p className="text-zinc-400 text-sm leading-relaxed max-w-xs">{t('auth.registerSubtitle')}</p>
        </div>
      </div>
    </div>
  );
}

function Field({ id, label, req, err, children }: { id: string; label: string; req?: boolean; err?: string | null; children: React.ReactNode }) {
  // 可访问性（OP-36）：label htmlFor ↔ input id 关联，错误行 role=alert + 稳定 id 供
  // aria-describedby 引用。此前 8 个输入框全部无 label 关联，读屏用户不知道焦点在哪个字段。
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-zinc-700 mb-2">{label}{req && <span className="text-red-400 ml-0.5">*</span>}</label>
      {children}
      {err && <p id={`${id}-error`} role="alert" className="mt-1.5 text-xs text-red-500">{err}</p>}
    </div>
  );
}
