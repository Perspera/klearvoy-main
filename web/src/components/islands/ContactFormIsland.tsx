import { useEffect, useState } from 'preact/hooks';

interface Labels {
  name: string;
  email: string;
  phone: string;
  company: string;
  subject: string;
  message: string;
  send: string;
  sending: string;
  successTitle: string;
  successMessage: string;
  sendAnother: string;
  errorMessage: string;
  replyNotice: string;
}

export default function ContactFormIsland({ labels }: { labels: Labels }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [company, setCompany] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    if (sp.get('subject')) setSubject(sp.get('subject') || '');
    if (sp.get('message')) setMessage(sp.get('message') || '');
  }, []);

  async function handleSubmit(e: Event) {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const res = await fetch('/api/klearvoy/public/contacts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, phone, company, subject, message }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        setError(json?.error?.message || labels.errorMessage);
        return;
      }
      setSubmitted(true);
      setName('');
      setEmail('');
      setPhone('');
      setCompany('');
      setSubject('');
      setMessage('');
    } catch {
      setError(labels.errorMessage);
    } finally {
      setSubmitting(false);
    }
  }

  if (submitted) {
    return (
      <div class="rounded-2xl border border-emerald-200 bg-emerald-50 p-8 text-center">
        <h3 class="text-xl font-semibold text-emerald-900">{labels.successTitle}</h3>
        <p class="mt-2 text-sm text-emerald-800">{labels.successMessage}</p>
        <button
          type="button"
          onClick={() => setSubmitted(false)}
          class="btn-primary mt-6"
        >
          {labels.sendAnother}
        </button>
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
            minLength={2}
            maxLength={100}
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
            maxLength={200}
            value={email}
            onInput={(e) => setEmail((e.target as HTMLInputElement).value)}
            class="mt-1.5 w-full rounded-xl border border-border bg-surface px-4 py-2.5 text-sm text-ink"
          />
        </label>
      </div>

      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label class="block text-sm">
          <span class="font-medium text-ink">{labels.phone}</span>
          <input
            maxLength={50}
            value={phone}
            onInput={(e) => setPhone((e.target as HTMLInputElement).value)}
            class="mt-1.5 w-full rounded-xl border border-border bg-surface px-4 py-2.5 text-sm text-ink"
          />
        </label>
        <label class="block text-sm">
          <span class="font-medium text-ink">{labels.company}</span>
          <input
            maxLength={200}
            value={company}
            onInput={(e) => setCompany((e.target as HTMLInputElement).value)}
            class="mt-1.5 w-full rounded-xl border border-border bg-surface px-4 py-2.5 text-sm text-ink"
          />
        </label>
      </div>

      <label class="block text-sm">
        <span class="font-medium text-ink">{labels.subject}</span>
        <input
          maxLength={200}
          value={subject}
          onInput={(e) => setSubject((e.target as HTMLInputElement).value)}
          class="mt-1.5 w-full rounded-xl border border-border bg-surface px-4 py-2.5 text-sm text-ink"
        />
      </label>

      <label class="block text-sm">
        <span class="font-medium text-ink">{labels.message} *</span>
        <textarea
          required
          minLength={10}
          maxLength={5000}
          rows={5}
          value={message}
          onInput={(e) => setMessage((e.target as HTMLTextAreaElement).value)}
          class="mt-1.5 w-full rounded-xl border border-border bg-surface px-4 py-2.5 text-sm text-ink"
        />
      </label>

      <p class="text-xs text-muted">{labels.replyNotice}</p>

      <button type="submit" disabled={submitting} class="btn-primary w-full sm:w-auto">
        {submitting ? labels.sending : labels.send}
      </button>
    </form>
  );
}
