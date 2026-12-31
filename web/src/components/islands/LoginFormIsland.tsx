import { useState } from 'preact/hooks';
import { localeHref, type Lang } from '../../i18n';

interface Labels {
  email: string;
  password: string;
  submit: string;
  submitting: string;
  failed: string;
  noAccount: string;
  registerNow: string;
}

export default function LoginFormIsland({ lang, labels }: { lang: Lang; labels: Labels }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: Event) {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/klearvoy/auth/login', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        setError(json?.error?.message || labels.failed);
        return;
      }
      window.location.href = json.data?.user?.role === 'ADMIN' ? '/workbench/' : localeHref(lang, '/products');
    } catch {
      setError(labels.failed);
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} class="space-y-4 rounded-2xl border border-border bg-white p-6 shadow-sm sm:p-8">
      {error && (
        <div class="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}
      <label class="block text-sm">
        <span class="font-medium text-ink">{labels.email}</span>
        <input
          type="email"
          required
          value={email}
          onInput={(e) => setEmail((e.target as HTMLInputElement).value)}
          class="mt-1.5 w-full rounded-xl border border-border bg-surface px-4 py-2.5 text-sm text-ink"
        />
      </label>
      <label class="block text-sm">
        <span class="font-medium text-ink">{labels.password}</span>
        <input
          type="password"
          required
          value={password}
          onInput={(e) => setPassword((e.target as HTMLInputElement).value)}
          class="mt-1.5 w-full rounded-xl border border-border bg-surface px-4 py-2.5 text-sm text-ink"
        />
      </label>
      <button type="submit" disabled={loading} class="btn-primary w-full">
        {loading ? labels.submitting : labels.submit}
      </button>
      <p class="pt-2 text-center text-sm text-slate">
        {labels.noAccount}{' '}
        <a href={localeHref(lang, '/register')} class="font-semibold text-accent-deep hover:underline">
          {labels.registerNow}
        </a>
      </p>
    </form>
  );
}
