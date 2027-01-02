import { useState } from 'preact/hooks';
import { localeHref, type Lang } from '../../i18n';

const COUNTRIES = [
  'United States', 'United Kingdom', 'Canada', 'Australia', 'Germany', 'France', 'Italy', 'Spain',
  'Portugal', 'Netherlands', 'Belgium', 'Switzerland', 'Austria', 'Poland', 'Czech Republic', 'Serbia',
  'Ukraine', 'Russia', 'Turkey', 'United Arab Emirates', 'Saudi Arabia', 'Israel', 'Egypt', 'South Africa',
  'India', 'Singapore', 'Malaysia', 'Thailand', 'Vietnam', 'Japan', 'South Korea', 'China',
];

interface Labels {
  email: string;
  password: string;
  confirmPassword: string;
  showPassword: string;
  hidePassword: string;
  name: string;
  phone: string;
  company: string;
  country: string;
  position: string;
  source: string;
  positions: string[];
  sources: { value: string; label: string }[];
  submit: string;
  submitting: string;
  privacyNotice: string;
  privacyLink: string;
  successPending: string;
  successReady: string;
  approvalNotice: string;
  readyNotice: string;
  loginCta: string;
  passwordHint: string;
  passwordMismatch: string;
  passwordTooLong: string;
  errorFallback: string;
  nameRequired?: string;
  companyRequired?: string;
  emailInvalid?: string;
  errorCodes?: Record<string, string>;
}

export default function RegisterFormIsland({ lang, labels }: { lang: Lang; labels: Labels }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [company, setCompany] = useState('');
  const [country, setCountry] = useState('');
  const [position, setPosition] = useState('');
  const [sourceChannel, setSourceChannel] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<{ approvalRequired: boolean } | null>(null);

  async function handleSubmit(e: Event) {
    e.preventDefault();
    setError('');
    if (name.trim().length < 2) {
      setError(labels.nameRequired || labels.errorCodes?.VALIDATION_ERROR || labels.errorFallback);
      return;
    }
    if (company.trim().length < 2) {
      setError(labels.companyRequired || labels.errorCodes?.VALIDATION_ERROR || labels.errorFallback);
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) {
      setError(labels.emailInvalid || labels.errorCodes?.EMAIL_INVALID || labels.errorFallback);
      return;
    }
    const byteLen = new TextEncoder().encode(password).length;
    if (password.length < 12) {
      setError(labels.passwordHint);
      return;
    }
    if (byteLen > 72) {
      setError(labels.passwordTooLong);
      return;
    }
    if (password !== confirmPassword) {
      setError(labels.passwordMismatch);
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/klearvoy/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim(),
          password,
          name: name.trim(),
          phone: phone.trim(),
          company: company.trim(),
          country: country.trim(),
          position: position.trim(),
          source_channel: sourceChannel,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        const code = String(json?.error?.code || '');
        if (code && labels.errorCodes?.[code]) setError(labels.errorCodes[code]!);
        else setError(labels.errorFallback);
        return;
      }
      setDone({ approvalRequired: Boolean(json.data?.approvalRequired) });
    } catch {
      setError(labels.errorFallback);
    } finally {
      setSubmitting(false);
    }
  }

  if (done) {
    return (
      <div role="status" class="rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-center">
        <p class="text-sm font-semibold text-emerald-900">
          {done.approvalRequired ? labels.successPending : labels.successReady}
        </p>
        <p class="mt-2 rounded-xl bg-white/70 px-4 py-3 text-xs text-emerald-800">
          {done.approvalRequired ? labels.approvalNotice : labels.readyNotice}
        </p>
        <a href={localeHref(lang, '/login')} class="btn-primary mt-5 inline-flex rounded-full px-6 text-xs">
          {labels.loginCta}
        </a>
      </div>
    );
  }

  return (
    <form noValidate onSubmit={handleSubmit} class="space-y-4">
      {error && (
        <div role="alert" class="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}
      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label class="block text-sm">
          <span class="font-medium text-ink">{labels.name} *</span>
          <input id="reg-name" name="name" autoComplete="name" required maxLength={100} value={name} onInput={(e) => setName((e.target as HTMLInputElement).value)} class="mt-1.5 w-full rounded-xl border border-border bg-surface px-4 py-2.5 text-sm" />
        </label>
        <label class="block text-sm">
          <span class="font-medium text-ink">{labels.company} *</span>
          <input id="reg-company" name="company" autoComplete="organization" required maxLength={200} value={company} onInput={(e) => setCompany((e.target as HTMLInputElement).value)} class="mt-1.5 w-full rounded-xl border border-border bg-surface px-4 py-2.5 text-sm" />
        </label>
      </div>
      <label class="block text-sm">
        <span class="font-medium text-ink">{labels.email} *</span>
        <input id="reg-email" name="email" autoComplete="email" type="email" required maxLength={255} value={email} onInput={(e) => setEmail((e.target as HTMLInputElement).value)} class="mt-1.5 w-full rounded-xl border border-border bg-surface px-4 py-2.5 text-sm" />
      </label>
      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label class="block text-sm">
          <span class="font-medium text-ink">{labels.password} *</span>
          <div class="relative mt-1.5">
            {showPw ? (
              <input id="reg-password" name="password" autoComplete="new-password" type="text" required minLength={12} value={password} onInput={(e) => setPassword((e.target as HTMLInputElement).value)} class="w-full rounded-xl border border-border bg-surface px-4 py-2.5 pe-14 text-sm" />
            ) : (
              <input id="reg-password" name="password" autoComplete="new-password" type="password" required minLength={12} value={password} onInput={(e) => setPassword((e.target as HTMLInputElement).value)} class="w-full rounded-xl border border-border bg-surface px-4 py-2.5 pe-14 text-sm" />
            )}
            <button type="button" aria-pressed={showPw} onClick={() => setShowPw((v) => !v)} class="absolute inset-y-0 end-3 cursor-pointer text-xs text-muted">
              {showPw ? labels.hidePassword : labels.showPassword}
            </button>
          </div>
          <span class="mt-1 block text-xs text-muted">{labels.passwordHint}</span>
        </label>
        <label class="block text-sm">
          <span class="font-medium text-ink">{labels.confirmPassword} *</span>
          {showPw ? (
            <input id="reg-confirm-password" name="confirmPassword" autoComplete="new-password" type="text" required minLength={12} value={confirmPassword} onInput={(e) => setConfirmPassword((e.target as HTMLInputElement).value)} class="mt-1.5 w-full rounded-xl border border-border bg-surface px-4 py-2.5 text-sm" />
          ) : (
            <input id="reg-confirm-password" name="confirmPassword" autoComplete="new-password" type="password" required minLength={12} value={confirmPassword} onInput={(e) => setConfirmPassword((e.target as HTMLInputElement).value)} class="mt-1.5 w-full rounded-xl border border-border bg-surface px-4 py-2.5 text-sm" />
          )}
        </label>
      </div>
      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label class="block text-sm">
          <span class="font-medium text-ink">{labels.phone}</span>
          <input id="reg-phone" name="phone" type="tel" autoComplete="tel" maxLength={50} value={phone} onInput={(e) => setPhone((e.target as HTMLInputElement).value)} class="mt-1.5 w-full rounded-xl border border-border bg-surface px-4 py-2.5 text-sm" />
        </label>
        <label class="block text-sm">
          <span class="font-medium text-ink">{labels.country}</span>
          <input id="reg-country" name="country" autoComplete="country-name" list="kv-countries" maxLength={100} value={country} onInput={(e) => setCountry((e.target as HTMLInputElement).value)} class="mt-1.5 w-full rounded-xl border border-border bg-surface px-4 py-2.5 text-sm" />
          <datalist id="kv-countries">
            {COUNTRIES.map((c) => <option key={c} value={c} />)}
          </datalist>
        </label>
      </div>
      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label class="block text-sm">
          <span class="font-medium text-ink">{labels.position}</span>
          <input list="kv-positions" maxLength={100} value={position} onInput={(e) => setPosition((e.target as HTMLInputElement).value)} class="mt-1.5 w-full rounded-xl border border-border bg-surface px-4 py-2.5 text-sm" />
          <datalist id="kv-positions">
            {labels.positions.map((p) => <option key={p} value={p} />)}
          </datalist>
        </label>
        <label class="block text-sm">
          <span class="font-medium text-ink">{labels.source}</span>
          <select value={sourceChannel} onChange={(e) => setSourceChannel((e.target as HTMLSelectElement).value)} class="mt-1.5 w-full rounded-xl border border-border bg-surface px-4 py-2.5 text-sm">
            <option value="">-</option>
            {labels.sources.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </label>
      </div>
      <p class="text-xs text-muted">
        {labels.privacyNotice}{' '}
        <a href={localeHref(lang, '/privacy')} class="font-medium text-accent-deep underline underline-offset-2">{labels.privacyLink}</a>
      </p>
      <button type="submit" disabled={submitting} class="btn-primary w-full rounded-full cursor-pointer">
        {submitting ? labels.submitting : labels.submit}
      </button>
    </form>
  );
}
