import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiRequest, setCsrfToken } from '../services/api';
import { AdminProfile } from '../types';

interface AuthContextValue {
  admin: AdminProfile | null;
  loading: boolean;
  isSuperuser: boolean;
  hasPermission: (perm: string) => boolean;
  refresh: () => Promise<void>;
  login: (username: string, password: string, totpCode?: string) => Promise<{ requires_totp: boolean }>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [admin, setAdmin] = useState<AdminProfile | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = async () => {
    try {
      const res = await apiRequest<{ authenticated: boolean; csrf_token?: string; admin?: AdminProfile }>('/auth/me');
      if (res.csrf_token) setCsrfToken(res.csrf_token);
      setAdmin(res.admin || null);
    } catch {
      setAdmin(null);
      setCsrfToken(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refresh();
  }, []);

  const login = async (username: string, password: string, totpCode?: string) => {
    const res = await apiRequest<{ authenticated: boolean; requires_totp: boolean; csrf_token?: string; admin?: AdminProfile }>('/auth/login', {
      method: 'POST',
      body: { username, password, totp_code: totpCode || null },
    });
    if (res.requires_totp && !res.authenticated) {
      return { requires_totp: true };
    }
    if (res.csrf_token) setCsrfToken(res.csrf_token);
    setAdmin(res.admin || null);
    return { requires_totp: false };
  };

  const logout = async () => {
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
    } finally {
      setAdmin(null);
      setCsrfToken(null);
    }
  };

  const isSuperuser = Boolean(admin?.is_superuser);
  const hasPermission = useCallback(
    (perm: string) => {
      if (!admin) return false;
      if (admin.is_superuser) return true;
      return (admin.permissions || []).includes(perm);
    },
    [admin]
  );

  return (
    <AuthContext.Provider value={{ admin, loading, isSuperuser, hasPermission, refresh, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
