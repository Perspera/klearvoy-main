'use client';

import { FormEvent, Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { apiClient } from '@/lib/api';
import { isEmail, hasErrors, type FieldErrors } from '@/lib/useFormState';
import { passwordExceedsBcryptLimit } from '@/lib/password-policy';

const EMAIL_MAX = 255;

/** 登录成功后只回到站内后台路径。 */
export function safeAdminNext(raw: string | null): string {
  if (!raw || !raw.startsWith('/admin') || raw.startsWith('//') || raw.startsWith('/admin/login')) return '/admin';
  if (raw.includes('://') || raw.includes('\\')) return '/admin';
  return raw;
}

function AdminLoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const { login, logout, isAdmin, isLoading } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isLoading && isAdmin) router.replace(safeAdminNext(params.get('next')));
  }, [isAdmin, isLoading, params, router]);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const next: FieldErrors = {};
    const trimmed = email.trim();
    if (!trimmed) next.email = '请填写邮箱';
    else if (!isEmail(trimmed)) next.email = '邮箱格式不正确';
    else if (trimmed.length > EMAIL_MAX) next.email = '邮箱过长';
    if (!password) next.password = '请填写密码';
    else if (passwordExceedsBcryptLimit(password)) next.password = '密码过长';
    if (hasErrors(next)) {
      setErrors(next);
      return;
    }
    setSubmitting(true);
    setErrors({});
    try {
      const response = await apiClient.login({ email: trimmed, password });
      if (response.success && response.data) {
        const user = response.data.user;
        if (user.role !== 'ADMIN') {
          await logout();
          setErrors({ general: '这个账号不能进入管理后台。请使用管理员账号，或从官网入口登录。' });
          return;
        }
        login(response.data.accessToken ?? null, user);
        router.push(safeAdminNext(params.get('next')));
      }
    } catch (error) {
      setErrors({ general: error instanceof Error ? error.message : '登录失败' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="admin-dark admin-login">
      <section className="admin-login-brand" aria-label="Klearvoy 工作台">
        <div className="admin-login-brand-inner">
          <div className="admin-login-mark" aria-hidden="true" />
          <div className="eyebrow">ADMIN WORKBENCH</div>
          <h1>KLEARVOY</h1>
          <p className="cn">青砚</p>
          <p>管理后台工作台。使用管理员账号登录，管理产品、内容和询盘。</p>
        </div>
      </section>
      <section className="admin-login-pane">
        <h2>登录管理后台</h2>
        <p className="sub">请使用管理员账号进入工作台。</p>
        {errors.general ? <p className="admin-login-alert" role="alert">{errors.general}</p> : null}
        <form onSubmit={onSubmit} noValidate>
          <div className={`field${errors.email ? ' is-error' : ''}`}>
            <label htmlFor="admin-email">邮箱</label>
            <div className="field-control">
              <input
                id="admin-email"
                name="email"
                type="email"
                autoComplete="username"
                placeholder="admin@klearvoy.com"
                value={email}
                maxLength={EMAIL_MAX}
                disabled={submitting}
                aria-invalid={!!errors.email}
                aria-describedby={errors.email ? 'admin-email-error' : undefined}
                onChange={(event) => setEmail(event.target.value)}
              />
            </div>
            {errors.email ? <p id="admin-email-error" className="hint" role="alert">{errors.email}</p> : null}
          </div>
          <div className={`field${errors.password ? ' is-error' : ''}`}>
            <label htmlFor="admin-password">密码</label>
            <div className="field-control">
              <input
                id="admin-password"
                name="password"
                type="password"
                autoComplete="current-password"
                placeholder="请输入密码"
                value={password}
                disabled={submitting}
                aria-invalid={!!errors.password}
                aria-describedby={errors.password ? 'admin-password-error' : undefined}
                onChange={(event) => setPassword(event.target.value)}
              />
            </div>
            {errors.password ? <p id="admin-password-error" className="hint" role="alert">{errors.password}</p> : null}
          </div>
          <button type="submit" className="admin-btn-primary cursor-pointer" disabled={submitting}>
            {submitting ? '登录中…' : '登录'}
          </button>
        </form>
        <p className="admin-login-foot">
          返回官网请走<Link href="/">前台入口</Link>。需要开通账号时，请联系系统管理员。
        </p>
      </section>
    </div>
  );
}

export default function AdminLoginPage() {
  return (
    <Suspense fallback={<div className="admin-dark flex min-h-dvh items-center justify-center"><p style={{ color: 'var(--muted)' }}>正在验证权限...</p></div>}>
      <AdminLoginForm />
    </Suspense>
  );
}
