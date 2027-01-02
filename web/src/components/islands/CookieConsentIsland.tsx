import { useEffect, useState } from 'preact/hooks';

const CONSENT_KEY = 'cookie-consent';

interface Props {
  privacyHref: string;
  gaId?: string;
  labels: {
    message: string;
    privacy: string;
    accept: string;
    decline: string;
  };
}

function injectGA(gaId: string) {
  if (!/^G-[A-Z0-9]+$/.test(gaId)) return;
  if (document.getElementById('kv-ga4-script')) return;
  const s = document.createElement('script');
  s.id = 'kv-ga4-script';
  s.async = true;
  s.src = `https://www.googletagmanager.com/gtag/js?id=${gaId}`;
  document.head.appendChild(s);
  const w = window as any;
  w.dataLayer = w.dataLayer || [];
  w.gtag = function () {
    w.dataLayer.push(arguments);
  };
  w.gtag('js', new Date());
  w.gtag('config', gaId);
}

export default function CookieConsentIsland({ privacyHref, gaId = '', labels }: Props) {
  const [status, setStatus] = useState<'unknown' | 'granted' | 'denied' | 'unset'>('unknown');

  useEffect(() => {
    const sync = () => {
      try {
        const val = localStorage.getItem(CONSENT_KEY);
        if (val === 'granted') {
          setStatus('granted');
          if (gaId) injectGA(gaId);
        } else if (val === 'denied') {
          setStatus('denied');
        } else {
          setStatus('unset');
        }
      } catch {
        setStatus('unset');
      }
    };
    sync();
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [gaId]);

  function decide(val: 'granted' | 'denied') {
    try {
      localStorage.setItem(CONSENT_KEY, val);
    } catch {
      // ignore storage errors
    }
    setStatus(val);
    delete document.documentElement.dataset.kvCookieOpen;
    if (val === 'granted' && gaId) injectGA(gaId);
  }

  useEffect(() => {
    if (status === 'unset') {
      document.documentElement.dataset.kvCookieOpen = '1';
    } else {
      delete document.documentElement.dataset.kvCookieOpen;
    }
    return () => {
      delete document.documentElement.dataset.kvCookieOpen;
    };
  }, [status]);

  if (status !== 'unset') return null;

  return (
    <div
      role="region"
      aria-label={`Cookie · ${labels.privacy}`}
      class="fixed inset-x-4 bottom-4 z-40 mx-auto max-w-3xl rounded-2xl border border-border bg-white/95 p-4 shadow-xl backdrop-blur"
    >
      <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p class="m-0 text-xs leading-relaxed text-slate">
          {labels.message}{' '}
          <a href={privacyHref} class="font-medium text-accent-deep underline underline-offset-2">
            {labels.privacy}
          </a>
        </p>
        <div class="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => decide('denied')}
            class="btn-secondary min-h-9 rounded-full px-4 py-1.5 text-xs cursor-pointer"
          >
            {labels.decline}
          </button>
          <button
            type="button"
            onClick={() => decide('granted')}
            class="btn-primary min-h-9 rounded-full px-4 py-1.5 text-xs cursor-pointer"
          >
            {labels.accept}
          </button>
        </div>
      </div>
    </div>
  );
}
