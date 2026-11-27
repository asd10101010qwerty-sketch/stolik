import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { SessionUser } from '@shared/types.ts';
import { ApiError, SUBSCRIPTION_EXPIRED_EVENT, UNAUTHORIZED_EVENT, api } from './api.ts';

interface SessionContextValue {
  user: SessionUser | null;
  /** true, пока не выяснили, есть ли сессия */
  checking: boolean;
  setUser: (user: SessionUser | null) => void;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
}

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [checking, setChecking] = useState(true);

  const refresh = useCallback(async () => {
    try {
      setUser(await api.get<SessionUser>('/api/auth/me'));
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) setUser(null);
      else throw err;
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    refresh().catch(() => setChecking(false));
  }, [refresh]);

  // Сервер сообщил, что сессия закончилась или пробный период истёк — обновляем состояние
  useEffect(() => {
    const onExpired = () => { refresh().catch(() => undefined); };
    const onUnauthorized = () => setUser(null);
    window.addEventListener(SUBSCRIPTION_EXPIRED_EVENT, onExpired);
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => {
      window.removeEventListener(SUBSCRIPTION_EXPIRED_EVENT, onExpired);
      window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    };
  }, [refresh]);

  const logout = useCallback(async () => {
    await api.post('/api/auth/logout');
    setUser(null);
  }, []);

  const value = useMemo(() => ({ user, checking, setUser, refresh, logout }), [user, checking, refresh, logout]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used inside SessionProvider');
  return ctx;
}
