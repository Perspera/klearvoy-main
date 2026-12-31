import { useEffect, useState } from 'preact/hooks';
import { localeHref, type Lang } from '../../i18n';

interface UserInfo {
  id: string;
  name: string;
  email: string;
  role: string;
}

interface Props {
  lang: Lang;
  mode?: 'desktop' | 'mobile';
  welcomeLabel: string;
  logoutLabel: string;
  adminLabel: string;
  contactLabel?: string;
}

/**
 * Matches original klearvoy-web Navbar behavior:
 * - Unauthenticated guests see NO login button in the top bar.
 * - Authenticated users see welcome name, Contact link (replacing Get Quote), Admin link (if ADMIN), and Logout.
 */
let sharedAuthMePromise: Promise<UserInfo | null> | null = null;

function fetchAuthMeOnce(): Promise<UserInfo | null> {
  if (!sharedAuthMePromise) {
    sharedAuthMePromise = fetch('/api/klearvoy/auth/me', { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => (json?.success && json.data?.user ? (json.data.user as UserInfo) : null))
      .catch(() => null);
  }
  return sharedAuthMePromise;
}

export default function NavAuthIsland({
  lang,
  mode = 'desktop',
  welcomeLabel,
  logoutLabel,
  adminLabel,
  contactLabel = 'Contact',
}: Props) {
  const [user, setUser] = useState<UserInfo | null>(null);

  useEffect(() => {
    let active = true;
    fetchAuthMeOnce().then((u) => {
      if (!active || !u) return;
      setUser(u);
      document.documentElement.dataset.kvAuth = '1';
      document.querySelectorAll('[data-kv-guest-cta]').forEach((el) => {
        (el as HTMLElement).style.display = 'none';
      });
    });
    return () => {
      active = false;
    };
  }, []);

  async function handleLogout() {
    sharedAuthMePromise = null;
    try {
      await fetch('/api/klearvoy/auth/logout', {
        method: 'POST',
        credentials: 'include',
      });
    } finally {
      setUser(null);
      delete document.documentElement.dataset.kvAuth;
      window.location.href = localeHref(lang, '/');
    }
  }

  if (!user) return null;

  if (mode === 'mobile') {
    return (
      <div class="mt-3 border-t border-black/10 pt-3 space-y-2">
        <p class="text-xs text-slate">
          {welcomeLabel.replace('{{name}}', user.name || user.email)}
        </p>
        <a
          href={localeHref(lang, '/contact')}
          class="block rounded-xl px-3 py-2 text-sm text-ink hover:bg-surface"
        >
          {contactLabel}
        </a>
        {user.role === 'ADMIN' && (
          <a
            href="/admin/"
            class="block rounded-full bg-ink px-3 py-2 text-center text-xs font-medium text-white hover:bg-ink-soft"
          >
            {adminLabel}
          </a>
        )}
        <button
          type="button"
          onClick={handleLogout}
          class="w-full cursor-pointer rounded-full border border-black/15 px-3 py-2 text-xs text-ink hover:bg-surface"
        >
          {logoutLabel}
        </button>
      </div>
    );
  }

  return (
    <div class="flex items-center gap-3">
      <a
        href={localeHref(lang, '/contact')}
        class="text-xs font-medium text-slate hover:text-ink"
      >
        {contactLabel}
      </a>
      <span class="text-xs text-slate">
        {welcomeLabel.replace('{{name}}', user.name || user.email)}
      </span>
      {user.role === 'ADMIN' && (
        <a
          href="/admin/"
          class="inline-flex items-center rounded-full bg-ink px-3 py-1 text-xs font-medium text-white hover:bg-ink-soft"
        >
          {adminLabel}
        </a>
      )}
      <button
        type="button"
        onClick={handleLogout}
        class="cursor-pointer text-xs font-medium text-slate hover:text-ink"
      >
        {logoutLabel}
      </button>
    </div>
  );
}
