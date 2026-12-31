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
    fetch('/api/klearvoy/auth/me', { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!active) return;
        if (json?.success && json.data?.user) {
          setUser(json.data.user);
          document.documentElement.dataset.kvAuth = '1';
          document.querySelectorAll('[data-kv-guest-cta]').forEach((el) => {
            (el as HTMLElement).style.display = 'none';
          });
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  async function handleLogout() {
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
      <div class="mt-3 border-t border-white/10 pt-3 space-y-2">
        <p class="text-xs text-zinc-400">
          {welcomeLabel.replace('{{name}}', user.name || user.email)}
        </p>
        <a
          href={localeHref(lang, '/contact')}
          class="block rounded-xl px-3 py-2 text-sm text-zinc-200 hover:bg-white/10"
        >
          {contactLabel}
        </a>
        {user.role === 'ADMIN' && (
          <a
            href="/admin/"
            class="block rounded-xl bg-accent px-3 py-2 text-center text-xs font-semibold text-white"
          >
            {adminLabel}
          </a>
        )}
        <button
          type="button"
          onClick={handleLogout}
          class="w-full rounded-xl border border-white/15 px-3 py-2 text-xs text-zinc-200 hover:bg-white/10 cursor-pointer"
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
        class="text-xs font-medium text-white/85 hover:text-white"
      >
        {contactLabel}
      </a>
      <span class="text-xs text-zinc-300">
        {welcomeLabel.replace('{{name}}', user.name || user.email)}
      </span>
      {user.role === 'ADMIN' && (
        <a
          href="/admin/"
          class="btn-on-ink rounded-full px-4 py-1.5 min-h-9 text-xs"
        >
          {adminLabel}
        </a>
      )}
      <button
        type="button"
        onClick={handleLogout}
        class="text-xs font-medium text-white/80 hover:text-white cursor-pointer"
      >
        {logoutLabel}
      </button>
    </div>
  );
}
