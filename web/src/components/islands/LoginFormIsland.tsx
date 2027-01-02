import { useState } from 'preact/hooks';
import { localeHref, type Lang } from '../../i18n';

interface Labels {
  email: string;
  password: string;
  showPassword: string;
  hidePassword: string;
  submit: string;
  submitting: string;
  invalidCreds: string;
  disabled: string;
  networkError: string;
  emailInvalid: string;
  passwordRequired: string;
  passwordTooLong: string;
  errorCodes?: Record<string, string>;
}

export default function LoginFormIsland({ lang, labels }: { lang: Lang; labels: Labels }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: Event) {
    e.preventDefault();
    setError('');
    const em = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em) || em.length > 255) {
      setError(labels.emailInvalid);
      return;
    }
    if (!password) {
      setError(labels.passwordRequired);
      return;
    }
    if (new TextEncoder().encode(password).length > 72) {
      setError(labels.passwordTooLong);
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/klearvoy/auth/login', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: em, password }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        const code = String(json?.error?.code || '');
        if (code && labels.errorCodes?.[code]) setError(labels.errorCodes[code]!);
        else if (code === 'ACCOUNT_DISABLED') setError(labels.disabled);
        else setError(labels.invalidCreds);
        return;
      }
      const role = json.data?.user?.role;
      window.location.href = role === 'ADMIN' ? '/admin/' : localeHref(lang, '/');
    } catch {
      setError(labels.networkError);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form noValidate onSubmit={handleSubmit} class="space-y-4">
      {error && (
        <div role="alert" class="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}
      <label class="block text-sm">
        <span class="font-medium text-ink">{labels.email}</span>
        <input
          id="login-email"
          name="email"
          type="email"
          required
          maxLength={255}
          autoComplete="username"
          value={email}
          aria-invalid={!!error && !email.includes('@')}
          onInput={(e) => setEmail((e.target as HTMLInputElement).value)}
          class="mt-1.5 w-full rounded-xl border border-border bg-surface px-4 py-2.5 text-sm text-ink"
        />
      </label>
      <label class="block text-sm">
        <span class="font-medium text-ink">{labels.password}</span>
        <div class="relative mt-1.5">
          {showPw ? (
            <input
              id="login-password"
              name="password"
              type="text"
              required
              autoComplete="current-password"
              aria-invalid={!!error}
              value={password}
              onInput={(e) => setPassword((e.target as HTMLInputElement).value)}
              class="w-full rounded-xl border border-border bg-surface px-4 py-2.5 pe-16 text-sm text-ink"
            />
          ) : (
            <input
              id="login-password"
              name="password"
              type="password"
              required
              autoComplete="current-password"
              aria-invalid={!!error}
              value={password}
              onInput={(e) => setPassword((e.target as HTMLInputElement).value)}
              class="w-full rounded-xl border border-border bg-surface px-4 py-2.5 pe-16 text-sm text-ink"
            />
          )}
          <button
            type="button"
            aria-pressed={showPw}
            onClick={() => setShowPw((v) => !v)}
            class="absolute inset-y-0 end-3 cursor-pointer text-xs font-medium text-muted hover:text-ink"
          >
            {showPw ? labels.hidePassword : labels.showPassword}
          </button>
        </div>
      </label>
      <button type="submit" disabled={submitting} class="btn-primary w-full rounded-full cursor-pointer">
        {submitting ? labels.submitting : labels.submit}
      </button>
    </form>
  );
}
