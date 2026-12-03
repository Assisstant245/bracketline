import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, getToken, setToken } from './api';
import { resetSocket } from './live';

const Ctx = createContext(null);
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(!getToken());   // nothing to check when there is no token

  useEffect(() => {
    if (!getToken()) return;
    api('/auth/me').then(r => setUser(r.user)).catch(() => setToken(null)).finally(() => setReady(true));
  }, []);

  const logout = useCallback(() => { setToken(null); setUser(null); resetSocket(); }, []);
  useEffect(() => {
    window.addEventListener('bl:unauthorized', logout);
    return () => window.removeEventListener('bl:unauthorized', logout);
  }, [logout]);

  const value = useMemo(() => ({
    user, ready, logout,
    isOrganizer: user?.role === 'organizer' || user?.role === 'admin',
    isAdmin: user?.role === 'admin',
    isScorekeeper: user?.role === 'scorekeeper',
    isParticipant: user?.role === 'participant',
    async login(email, password) {
      const r = await api('/auth/login', { method: 'POST', body: { email, password }, auth: false });
      setToken(r.token); setUser(r.user); resetSocket(); return r.user;
    },
    async register(data) {
      const r = await api('/auth/register', { method: 'POST', body: data, auth: false });
      setToken(r.token); setUser(r.user); resetSocket(); return r.user;
    },
    setUser,
  }), [user, ready, logout]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
