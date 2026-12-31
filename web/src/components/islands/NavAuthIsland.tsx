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
  loginLabel: string;
  logoutLabel: string;
  adminLabel: string;
}

export default function NavAuthIsland({ lang, loginLabel, logoutLabel, adminLabel }: Props) {
  const [user, setUser] = useState<UserInfo | null>(null);
  const [loaded, setLoaded] = useState(false);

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
      .catch(() => {})
      .finally(() => {
        if (active) setLoaded(true);
      });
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

  if (!loaded) {
    return null;
  }

  if (!user) {
    return (
      <a
        href={localeHref(lang, '/login')}
        class="rounded-full border border-white/25 px-3 py-2 text-xs font-medium text-white hover:border-white/60"
      >
        {loginLabel}
      </a>
    );
  }

  return (
    <div class="flex items-center gap-2">
      {user.role === 'ADMIN' && (
        <a
          href="/workbench/"
          class="rounded-full bg-accent px-3 py-2 text-xs font-semibold text-white hover:bg-accent-hover"
        >
          {adminLabel}
        </a>
      )}
      <button
        type="button"
        onClick={handleLogout}
        class="rounded-full border border-white/25 px-3 py-2 text-xs font-medium text-zinc-200 hover:border-white/60 hover:text-white cursor-pointer"
      >
        {logoutLabel}
      </button>
    </div>
  );
}
