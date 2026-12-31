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
  welcomeLabel: string;
  logoutLabel: string;
  adminLabel: string;
}

/**
 * Matches original klearvoy-web Navbar behavior:
 * - Unauthenticated guests see NO login button in the top bar.
 * - Authenticated users see welcome name, Admin button (if ADMIN), and Logout.
 */
export default function NavAuthIsland({ lang, welcomeLabel, logoutLabel, adminLabel }: Props) {
  const [user, setUser] = useState<UserInfo | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/klearvoy/auth/me', { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!active) return;
        if (json?.success && json.data?.user) {
          setUser(json.data.user);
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
      window.location.href = localeHref(lang, '/');
    }
  }

  if (!user) {
    return null;
  }

  return (
    <div class="flex items-center gap-3">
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
