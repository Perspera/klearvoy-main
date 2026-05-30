'use client';

import { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { apiClient, UserResponse } from './api';

interface AuthContextType {
  user: UserResponse | null;
  token: string | null;
  isAuthenticated: boolean;
  isAdmin: boolean;
  login: (token: string, user: UserResponse) => void;
  logout: () => void;
  checkAuth: () => Promise<void>;
  isLoading: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// 验证用户对象是否有效
const isValidUser = (user: any): user is UserResponse => {
  return user && 
    typeof user.id === 'number' && 
    typeof user.email === 'string' && 
    typeof user.name === 'string' && 
    typeof user.role === 'string';
};

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserResponse | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const initAuth = async () => {
      const savedToken = typeof window !== 'undefined' ? localStorage.getItem('authToken') : null;
      const savedUser = typeof window !== 'undefined' ? localStorage.getItem('authUser') : null;
      
      if (savedToken && savedUser) {
        try {
          const parsedUser = JSON.parse(savedUser);
          if (isValidUser(parsedUser)) {
            setToken(savedToken);
            setUser(parsedUser);
            
            // 立即验证 token 是否仍然有效
            await checkAuthInternal(savedToken);
          } else {
            // 用户数据无效，清除
            clearAuth();
          }
        } catch {
          // 解析错误，清除
          clearAuth();
        }
      }
      setIsLoading(false);
    };
    
    initAuth();
  }, []);

  const clearAuth = () => {
    setToken(null);
    setUser(null);
    if (typeof window !== 'undefined') {
      localStorage.removeItem('authToken');
      localStorage.removeItem('authUser');
    }
  };

  const login = (newToken: string, newUser: UserResponse) => {
    setToken(newToken);
    setUser(newUser);
    if (typeof window !== 'undefined') {
      localStorage.setItem('authToken', newToken);
      localStorage.setItem('authUser', JSON.stringify(newUser));
    }
  };

  const logout = clearAuth;

  const checkAuthInternal = async (currentToken: string) => {
    try {
      const response = await apiClient.getCurrentUser();
      if (response.success && response.data) {
        setUser(response.data);
        if (typeof window !== 'undefined') {
          localStorage.setItem('authUser', JSON.stringify(response.data));
        }
      } else {
        logout();
      }
    } catch (error) {
      logout();
    }
  };

  const checkAuth = async () => {
    if (!token) return;
    await checkAuthInternal(token);
  };

  const isAdmin = user?.role === 'ADMIN' && !!token;
  const isAuthenticated = !!user && !!token && isValidUser(user);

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