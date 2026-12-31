export const LANGS = ['en', 'zh', 'ru', 'es', 'pt', 'ar', 'he', 'pl', 'sr', 'uk'] as const;

export const LANG_NAMES: Record<string, string> = {
  en: 'English',
  zh: '简体中文',
  ru: 'Русский',
  es: 'Español',
  pt: 'Português',
  ar: 'العربية',
  he: 'עברית',
  pl: 'Polski',
  sr: 'Srpski',
  uk: 'Українська',
};

export interface AdminUser {
  id: string;
  email: string;
  name: string;
  role: string;
  enabled: boolean;
}

export class ApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function adminFetch<T = any>(path: string, opts: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    ...(opts.headers as Record<string, string>),
  };
  if (!(opts.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(path, {
    credentials: 'include',
    ...opts,
    headers,
  });
  const json = await res.json().catch(() => ({}));
  if (res.status === 401 || res.status === 403) {
    if (!path.includes('/auth/me') && typeof window !== 'undefined') {
      window.location.href = '/admin/login/';
    }
    throw new ApiError(res.status, json?.error?.code || 'UNAUTHORIZED', json?.error?.message || '请重新登录');
  }
  if (!res.ok || json.success === false) {
    throw new ApiError(
      res.status,
      json?.error?.code || 'ERROR',
      json?.error?.message || `请求失败 (${res.status})`,
    );
  }
  return json.data as T;
}

export function formatBytes(n: number): string {
  if (!n || n <= 0) return '0 B';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}
