import { useEffect, useRef, useState } from 'preact/hooks';
import { consumePendingQuoteDraft } from '../../lib/workspaceStore';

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
  customizeRequest: string;
  subjects: {
    inquiry: string;
    custom: string;
    order: string;
    partnership: string;
    other: string;
  };
  errors: {
    nameRequired: string;
    nameTooShort: string;
    emailRequired: string;
    emailInvalid: string;
    messageRequired: string;
    messageTooShort: string;
  };
}

export default function ContactFormIsland({ labels }: { labels: Labels }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [company, setCompany] = useState('');
  const [subject, setSubject] = useState(labels.subjects.inquiry);
  const [message, setMessage] = useState('');
  const [website, setWebsite] = useState(''); // hidden honeypot
  const [isCustomNotice, setIsCustomNotice] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const type = (sp.get('type') || '').toLowerCase();
    if (type === 'custom') {
      setSubject(labels.subjects.custom);
      setIsCustomNotice(true);
    } else if (type === 'order') {
      setSubject(labels.subjects.order);
    } else if (type === 'project') {
      setSubject(labels.subjects.inquiry);
    }
    if (sp.get('subject')) setSubject(sp.get('subject') || labels.subjects.inquiry);
    const urlMsg = sp.get('message');
    if (urlMsg) {
      setMessage(urlMsg);
    } else {
      const draft = consumePendingQuoteDraft();
      if (draft) setMessage(draft);
    }
  }, []);

  function validate(): Record<string, string> {
    const errs: Record<string, string> = {};
    const n = name.trim();
    const em = email.trim();
    const msg = message.trim();
    if (!n) errs.name = labels.errors.nameRequired;
    else if (n.length < 2) errs.name = labels.errors.nameTooShort;
    if (!em) errs.email = labels.errors.emailRequired;
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) errs.email = labels.errors.emailInvalid;
    if (!msg) errs.message = labels.errors.messageRequired;
    else if (msg.length < 10) errs.message = labels.errors.messageTooShort;
    return errs;
  }

  async function handleSubmit(e: Event) {
    e.preventDefault();
    if (website.trim() !== '') {
      setSubmitted(true);
      return;
    }
    const errs = validate();
    setFieldErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setSubmitting(true);
    setError('');
    try {
      const res = await fetch('/api/klearvoy/public/contacts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          phone: phone.trim(),
          company: company.trim(),
          subject: subject.trim(),
          message: message.trim(),
        }),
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
      setSubject(labels.subjects.inquiry);
      setMessage('');
      setIsCustomNotice(false);
    } catch {
      setError(labels.errorMessage);
    } finally {
      setSubmitting(false);
    }
  }

  if (submitted) {
    return (
      <div role="status" class="rounded-2xl border border-emerald-200 bg-emerald-50 p-8 text-center">
        <h3 class="text-xl font-semibold text-emerald-900">{labels.successTitle}</h3>
        <p class="mt-2 text-sm text-emerald-800">{labels.successMessage}</p>
        <button
          type="button"
          onClick={() => {
            setSubmitted(false);
            setTimeout(() => nameRef.current?.focus(), 0);
          }}
          class="btn-primary mt-6 cursor-pointer"
        >
          {labels.sendAnother}
        </button>
      </div>
    );
  }

  const subjectOptions = [
    labels.subjects.inquiry,
    labels.subjects.custom,
    labels.subjects.order,
    labels.subjects.partnership,
    labels.subjects.other,
  ];
  const hasCustomSubject = subject && !subjectOptions.includes(subject);

  return (
    <form noValidate onSubmit={handleSubmit} class="space-y-4 rounded-[24px] bg-surface p-6 sm:p-8">
      {isCustomNotice && (
        <div class="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900">
          {labels.customizeRequest}
        </div>
      )}
      {error && (
        <div role="alert" class="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Hidden honeypot anti-spam field */}
      <input
        type="text"
        name="website"
        value={website}
        onInput={(e) => setWebsite((e.target as HTMLInputElement).value)}
        tabIndex={-1}
        aria-hidden="true"
        autocomplete="off"
        class="hidden"
      />

      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label class="block text-sm">
          <span class="font-medium text-ink">{labels.name} *</span>
          <input
            ref={nameRef}
            id="contact-name"
            maxLength={100}
            value={name}
            aria-invalid={!!fieldErrors.name}
            aria-describedby={fieldErrors.name ? 'err-name' : undefined}
            onBlur={() => setFieldErrors((p) => ({ ...p, name: validate().name || '' }))}
            onInput={(e) => {
              setName((e.target as HTMLInputElement).value);
              if (fieldErrors.name) setFieldErrors((p) => ({ ...p, name: '' }));
            }}
            name="name"
            autoComplete="name"
            class={`kv-input mt-1.5 ${fieldErrors.name ? '!border-red-500' : ''}`}
          />
          {fieldErrors.name && <span id="err-name" role="alert" class="mt-1 block text-xs text-red-600">{fieldErrors.name}</span>}
        </label>
        <label class="block text-sm">
          <span class="font-medium text-ink">{labels.email} *</span>
          <input
            id="contact-email"
            name="email"
            autoComplete="email"
            type="email"
            maxLength={200}
            value={email}
            aria-invalid={!!fieldErrors.email}
            aria-describedby={fieldErrors.email ? 'err-email' : undefined}
            onBlur={() => setFieldErrors((p) => ({ ...p, email: validate().email || '' }))}
            onInput={(e) => {
              setEmail((e.target as HTMLInputElement).value);
              if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: '' }));
            }}
            class={`kv-input mt-1.5 ${fieldErrors.email ? '!border-red-500' : ''}`}
          />
          {fieldErrors.email && <span id="err-email" role="alert" class="mt-1 block text-xs text-red-600">{fieldErrors.email}</span>}
        </label>
      </div>

      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label class="block text-sm">
          <span class="font-medium text-ink">{labels.phone}</span>
          <input
            id="contact-phone"
            name="phone"
            type="tel"
            autoComplete="tel"
            maxLength={50}
            value={phone}
            onInput={(e) => setPhone((e.target as HTMLInputElement).value)}
            class="kv-input mt-1.5"
          />
        </label>
        <label class="block text-sm">
          <span class="font-medium text-ink">{labels.company}</span>
          <input
            id="contact-company"
            name="company"
            autoComplete="organization"
            maxLength={200}
            value={company}
            onInput={(e) => setCompany((e.target as HTMLInputElement).value)}
            class="kv-input mt-1.5"
          />
        </label>
      </div>

      <label class="block text-sm">
        <span class="font-medium text-ink">{labels.subject} *</span>
        <select
          id="contact-subject"
          name="subject"
          required
          value={subject}
          onChange={(e) => setSubject((e.target as HTMLSelectElement).value)}
          class="kv-input mt-1.5"
        >
          {hasCustomSubject && <option value={subject}>{subject}</option>}
          {subjectOptions.map((opt) => (
            <option key={opt} value={opt}>{opt}</option>
          ))}
        </select>
      </label>

      <label class="block text-sm">
        <span class="font-medium text-ink">{labels.message} *</span>
        <textarea
          id="contact-message"
          name="message"
          rows={5}
          maxLength={5000}
          value={message}
          aria-invalid={!!fieldErrors.message}
          aria-describedby={fieldErrors.message ? 'err-message' : undefined}
          onBlur={() => setFieldErrors((p) => ({ ...p, message: validate().message || '' }))}
          onInput={(e) => {
            setMessage((e.target as HTMLTextAreaElement).value);
            if (fieldErrors.message) setFieldErrors((p) => ({ ...p, message: '' }));
          }}
          class={`kv-input mt-1.5 ${fieldErrors.message ? '!border-red-500' : ''}`}
        />
        {fieldErrors.message && <span id="err-message" role="alert" class="mt-1 block text-xs text-red-600">{fieldErrors.message}</span>}
      </label>

      <div class="flex flex-wrap items-center justify-between gap-4 pt-2">
        <p class="text-xs text-muted">{labels.replyNotice}</p>
        <button type="submit" disabled={submitting} class="btn-primary rounded-full px-8 cursor-pointer">
          {submitting ? labels.sending : labels.send}
        </button>
      </div>
    </form>
  );
}
