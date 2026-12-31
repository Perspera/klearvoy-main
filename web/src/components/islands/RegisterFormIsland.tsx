import { useState } from 'preact/hooks';
import { localeHref, type Lang } from '../../i18n';

interface Labels {
  name: string;
  email: string;
  password: string;
  passwordHint: string;
  phone: string;
  company: string;
  country: string;
  submit: string;
  submitting: string;
  failed: string;
  haveAccount: string;
  loginNow: string;
  approvalTitle: string;
  approvalMessage: string;
  readyTitle: string;
  readyMessage: string;
}

export default function RegisterFormIsland({ lang, labels }: { lang: Lang; labels: Labels }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [company, setCompany] = useState('');
  const [country, setCountry] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<{ approvalRequired: boolean } | null>(null);

  async function handleSubmit(e: Event) {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/klearvoy/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, password, phone, company, country }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        setError(json?.error?.message || labels.failed);
        return;
      }
      setDone({ approvalRequired: Boolean(json.data?.approvalRequired) });
    } catch {
      setError(labels.failed);
    } finally {
      setLoading(false);
    }
  }

  if (done) {
    return (
      <div class="rounded-2xl border border-emerald-200 bg-emerald-50 p-8 text-center">
        <h3 class="text-xl font-semibold text-emerald-900">
          {done.approvalRequired ? labels.approvalTitle : labels.readyTitle}
        </h3>
        <p class="mt-2 text-sm text-emerald-800">
          {done.approvalRequired ? labels.approvalMessage : labels.readyMessage}
        </p>
        <a href={localeHref(lang, '/login')} class="btn-primary mt-6">
          {labels.loginNow}
        </a>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} class="space-y-4 rounded-2xl border border-border bg-white p-6 shadow-sm sm:p-8">
      {error && (
        <div class="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}
      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label class="block text-sm">
          <span class="font-medium text-ink">{labels.name} *</span>
          <input
            required
            value={name}
            onInput={(e) => setName((e.target as HTMLInputElement).value)}
            class="mt-1.5 w-full rounded-xl border border-border bg-surface px-4 py-2.5 text-sm text-ink"
          />
        </label>
        <label class="block text-sm">
          <span class="font-medium text-ink">{labels.email} *</span>
          <input
            type="email"
            required
            value={email}
            onInput={(e) => setEmail((e.target as HTMLInputElement).value)}
            class="mt-1.5 w-full rounded-xl border border-border bg-surface px-4 py-2.5 text-sm text-ink"
          />
        </label>
      </div>
      <label class="block text-sm">
        <span class="font-medium text-ink">{labels.password} *</span>
        <input
          type="password"
          required
          minLength={12}
          maxLength={72}
          value={password}
          onInput={(e) => setPassword((e.target as HTMLInputElement).value)}
          class="mt-1.5 w-full rounded-xl border border-border bg-surface px-4 py-2.5 text-sm text-ink"
        />
        <span class="mt-1 block text-xs text-muted">{labels.passwordHint}</span>
      </label>
      <div class="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <label class="block text-sm">
          <span class="font-medium text-ink">{labels.phone}</span>
          <input
            value={phone}
            onInput={(e) => setPhone((e.target as HTMLInputElement).value)}
            class="mt-1.5 w-full rounded-xl border border-border bg-surface px-4 py-2.5 text-sm text-ink"
          />
        </label>
        <label class="block text-sm">
          <span class="font-medium text-ink">{labels.company}</span>
          <input
            value={company}
            onInput={(e) => setCompany((e.target as HTMLInputElement).value)}
            class="mt-1.5 w-full rounded-xl border border-border bg-surface px-4 py-2.5 text-sm text-ink"
          />
        </label>
        <label class="block text-sm">
          <span class="font-medium text-ink">{labels.country}</span>
          <input
            value={country}
            onInput={(e) => setCountry((e.target as HTMLInputElement).value)}
            class="mt-1.5 w-full rounded-xl border border-border bg-surface px-4 py-2.5 text-sm text-ink"
          />
        </label>
      </div>
      <button type="submit" disabled={loading} class="btn-primary w-full">
        {loading ? labels.submitting : labels.submit}
      </button>
      <p class="pt-2 text-center text-sm text-slate">
        {labels.haveAccount}{' '}
        <a href={localeHref(lang, '/login')} class="font-semibold text-accent-deep hover:underline">
          {labels.loginNow}
        </a>
      </p>
    </form>
  );
}
