'use client';

import { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { apiClient, UserResponse, isLocalAuthMode, UNAUTHORIZED_EVENT } from './api';

interface AuthContextType {
  user: UserResponse | null;
  token: string | null;
  isAuthenticated: boolean;
  isAdmin: boolean;
  login: (token: string | null, user: UserResponse) => void;
  /**
   * 退出登录。**返回 Promise**：内部要先 `await` 后端登出（撤销会话），再清本地凭据。
   * 调用方在跳转前必须 await —— 否则跳转可能抢在清理之前发生（见 admin/layout.tsx）。
   */
  logout: () => Promise<void>;
  checkAuth: () => Promise<void>;
  isLoading: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// 验证用户对象是否有效
const isValidUser = (user: unknown): user is UserResponse => {
  if (typeof user !== 'object' || user === null) return false;
  const candidate = user as Record<string, unknown>;
  return (
    typeof candidate.id === 'number' &&
    typeof candidate.email === 'string' &&
    typeof candidate.name === 'string' &&
    typeof candidate.role === 'string'
  );
};

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserResponse | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const clearAuth = () => {
    setToken(null);
    setUser(null);
    if (typeof window !== 'undefined') {
      localStorage.removeItem('authToken');
      localStorage.removeItem('authUser');
    }
  };

  // KV-41：任何请求收到 401 → 清登录态；AdminRoute 会据此跳转 /admin/login。
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onUnauthorized = () => {
      setUser(null);
      setToken(null);
      localStorage.removeItem('authToken');
      localStorage.removeItem('authUser');
    };
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const boot = async () => {
      if (isLocalAuthMode()) {
        // 开发跨端口：localStorage 有凭证则直接恢复
        const savedToken = typeof window !== 'undefined' ? localStorage.getItem('authToken') : null;
        const savedUser = typeof window !== 'undefined' ? localStorage.getItem('authUser') : null;
        if (savedToken && savedUser) {
          try {
            const parsedUser = JSON.parse(savedUser);
            if (isValidUser(parsedUser)) {
              setToken(savedToken);
              setUser(parsedUser);
            } else {
              clearAuth();
            }
          } catch {
            clearAuth();
          }
        }
      } else {
        // 生产同域：以 httpOnly Cookie 认证，向后端查询当前用户完成水合
        try {
          const res = await apiClient.getCurrentUser();
          if (!cancelled && res.success && res.data) {
            setUser(res.data);
          }
        } catch {
          // 未登录/会话失效：保持登出
        }
      }
      if (!cancelled) setIsLoading(false);
    };
    boot();
    return () => { cancelled = true; };
  }, []);

  /**
   * 登录成功后写入会话。
   *
   * <p>OP-125：`newToken` 允许为 `null` —— 生产（Cookie 认证）下后端不回传 `accessToken`。
   * 此时**不能**去写 localStorage：写了会得到一个「有 authToken（null）、有 authUser」的
   * 半残状态，`boot()` 里 `savedToken && savedUser` 判定失败倒还好，但 `checkAuthInternal`
   * 会无条件刷 `authUser`，下次启动就变成「有 user、没 token」的伪登录态。
   * 故只把 token 放进内存 state，`authenticated` 在非本地模式本就不看 token
   * （见文件末尾 `authenticated` 的判定）。
   */
  const login = (newToken: string | null, newUser: UserResponse) => {
    setToken(newToken);
    setUser(newUser);
    if (newToken && isLocalAuthMode() && typeof window !== 'undefined') {
      // 开发跨端口回退：Cookie 仅同域生效，这里保留 Bearer
      localStorage.setItem('authToken', newToken);
      localStorage.setItem('authUser', JSON.stringify(newUser));
    }
  };

  const logout = async () => {
    // 调用后端清除 httpOnly cookie（两种模式都执行，本地模式同时清 storage）
    try {
      await apiClient.logout();
    } catch {}
    clearAuth();
  };

  const checkAuthInternal = async () => {
    try {
      const response = await apiClient.getCurrentUser();
      if (response.success && response.data) {
        setUser(response.data);
        if (isLocalAuthMode() && typeof window !== 'undefined') {
          localStorage.setItem('authUser', JSON.stringify(response.data));
        }
      } else {
        logout();
      }
    } catch {
      logout();
    }
  };

  const checkAuth = async () => {
    if (!user) return;
    await checkAuthInternal();
  };

  // 生产同域（Cookie 认证）只需 user 即可视为已认证；开发跨端口仍需 token
  const authenticated = !!user && (isLocalAuthMode() ? !!token : true);
  const isAdmin = authenticated && user?.role === 'ADMIN';
  const isAuthenticated = authenticated;

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isAuthenticated,
        isAdmin,
        login,
        logout,
        checkAuth,
        isLoading,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
