import { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { api, getToken } from './api';

const pollingRealtime = import.meta.env.VITE_REALTIME_MODE === 'polling';
export const isPollingRealtime = pollingRealtime;
let socket = null;
export function getSocket() {
  if (pollingRealtime) return null;
  if (!socket) socket = io({ auth: cb => cb({ token: getToken() }), reconnectionDelayMax: 5000 });
  return socket;
}

/** Reconnects after login or logout so the server puts the connection in the right private room (notifications). */
export function resetSocket() {
  if (pollingRealtime) return null;
  const s = getSocket();
  s.disconnect();
  s.connect();      // the auth callback reads the current token; hooks re-join their rooms on 'connect'
  return s;
}

/** 'live' when the real-time connection is up, otherwise 'connecting'. */
export function useConnection() {
  const [up, setUp] = useState(() => pollingRealtime ? navigator.onLine : getSocket().connected);
  useEffect(() => {
    if (pollingRealtime) {
      const on = () => setUp(true), off = () => setUp(false);
      window.addEventListener('online', on);
      window.addEventListener('offline', off);
      setUp(navigator.onLine);
      return () => {
        window.removeEventListener('online', on);
        window.removeEventListener('offline', off);
      };
    }
    const s = getSocket();
    const on = () => setUp(true), off = () => setUp(false);
    s.on('connect', on); s.on('disconnect', off); setUp(s.connected);
    return () => { s.off('connect', on); s.off('disconnect', off); };
  }, []);
  return up ? 'live' : 'connecting';
}

/**
 * Subscribes to one tournament. onMatch(match) runs for every changed match, onChange(reason) when the
 * bracket / participants / status changed. Re-joins automatically after a reconnect.
 */
export function useTournamentLive(slug, { onMatch, onChange } = {}) {
  const handlers = useRef({});
  handlers.current = { onMatch, onChange };
  useEffect(() => {
    if (!slug) return undefined;
    if (pollingRealtime) {
      let active = true;
      const poll = async () => {
        try {
          await api(`/tournaments/${encodeURIComponent(slug)}/bracket`);
          if (active) handlers.current.onChange?.('poll');
        } catch (error) {
          if (active) console.error('Tournament update polling failed:', error);
        }
      };
      poll();
      const timer = setInterval(poll, 5000);
      return () => { active = false; clearInterval(timer); };
    }
    const s = getSocket();
    const join = () => s.emit('join', slug);
    const m = p => p.slug === slug && handlers.current.onMatch?.(p.match);
    const t = p => p.slug === slug && handlers.current.onChange?.(p.reason);
    s.on('connect', join); s.on('match:update', m); s.on('tournament:update', t);
    if (s.connected) join();
    return () => { s.off('connect', join); s.off('match:update', m); s.off('tournament:update', t); s.emit('leave', slug); };
  }, [slug]);
}

/** Every public tournament's updates (the live scores board). */
export function useLiveBoard({ onMatch, onChange } = {}) {
  const handlers = useRef({});
  handlers.current = { onMatch, onChange };
  useEffect(() => {
    if (pollingRealtime) {
      let active = true;
      const poll = async () => {
        try {
          const { matches } = await api('/public/live', { auth: false });
          if (!active) return;
          matches.forEach(match => handlers.current.onMatch?.(match));
          handlers.current.onChange?.('poll');
        } catch (error) {
          if (active) console.error('Live score polling failed:', error);
        }
      };
      poll();
      const timer = setInterval(poll, 5000);
      return () => { active = false; clearInterval(timer); };
    }
    const s = getSocket();
    const join = () => s.emit('join-live');
    const m = p => handlers.current.onMatch?.(p.match, p);
    const t = p => handlers.current.onChange?.(p.reason, p);
    s.on('connect', join); s.on('match:update', m); s.on('tournament:update', t);
    if (s.connected) join();
    return () => { s.off('connect', join); s.off('match:update', m); s.off('tournament:update', t); };
  }, []);
}
