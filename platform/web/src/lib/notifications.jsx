import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from './api';
import { useAuth } from './auth';
import { getSocket, isPollingRealtime } from './live';
import { useToast } from './toast';

const Ctx = createContext({ unread: 0, refresh: () => {}, setUnread: () => {} });
export const useNotifications = () => useContext(Ctx);

/** Keeps the unread count in the sidebar current and shows a toast when a notification arrives in real time. */
export function NotificationsProvider({ children }) {
  const { user } = useAuth();
  const toast = useToast();
  const [unread, setUnread] = useState(0);
  const uid = user?.id;

  const refresh = useCallback(async () => {
    if (!uid) { setUnread(0); return; }
    try { setUnread((await api('/notifications/unread-count')).unread); } catch { /* offline: keep the old number */ }
  }, [uid]);
  useEffect(() => { refresh(); }, [refresh]);

  useEffect(() => {
    if (!uid) return undefined;
    if (isPollingRealtime) {
      const timer = setInterval(refresh, 15000);
      return () => clearInterval(timer);
    }
    const s = getSocket();
    const on = n => { setUnread(u => u + 1); toast.info(`${n.title}: ${n.message}`); };
    s.on('notification', on);
    return () => { s.off('notification', on); };
  }, [uid, toast]);

  const value = useMemo(() => ({ unread, refresh, setUnread }), [unread, refresh]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
