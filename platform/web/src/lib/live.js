import { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { getToken } from './api';

let socket = null;
export function getSocket() {
  if (!socket) socket = io({ auth: cb => cb({ token: getToken() }), reconnectionDelayMax: 5000 });
  return socket;
}

/** Reconnects after login or logout so the server puts the connection in the right private room (notifications). */
export function resetSocket() {
  const s = getSocket();
  s.disconnect();
  s.connect();      // the auth callback reads the current token; hooks re-join their rooms on 'connect'
  return s;
}

/** 'live' when the real-time connection is up, otherwise 'connecting'. */
export function useConnection() {
  const [up, setUp] = useState(() => getSocket().connected);
  useEffect(() => {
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
    const s = getSocket();
    const join = () => s.emit('join-live');
    const m = p => handlers.current.onMatch?.(p.match, p);
    const t = p => handlers.current.onChange?.(p.reason, p);
    s.on('connect', join); s.on('match:update', m); s.on('tournament:update', t);
    if (s.connected) join();
    return () => { s.off('connect', join); s.off('match:update', m); s.off('tournament:update', t); };
  }, []);
}
