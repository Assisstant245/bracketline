'use strict';
/**
 * Real-time updates (Socket.IO).
 * Clients join a room per tournament ("t:<slug>") and receive:
 *   match:update       { tournamentId, slug, match }      a single match changed (score, status, schedule...)
 *   tournament:update  { tournamentId, slug, reason }     the bracket / participants / status changed -> refetch
 * Writes only ever happen through the authorized REST API; sockets are read-only.
 */
const jwt = require('jsonwebtoken');
const { config } = require('./config');
const db = require('./db');

let io = null;

function init(httpServer) {
  const { Server } = require('socket.io');
  io = new Server(httpServer, { cors: { origin: config.corsOrigin || true } });

  io.on('connection', socket => {
    // signed-in sockets also get a private room for their own notifications
    try {
      const p = jwt.verify(String(socket.handshake.auth?.token || ''), config.jwtSecret);
      if (p?.sub) socket.join(`u:${p.sub}`);
    } catch { /* public visitor: no private room */ }

    socket.on('join', async (slug, ack) => {
      try {
        const { rows: [t] } = await db.query('SELECT id, organizer_id, is_public, status FROM tournaments WHERE slug = $1', [String(slug)]);
        if (!t) return ack && ack({ ok: false });
        let allowed = t.is_public && t.status !== 'draft';
        if (!allowed) {
          try {
            const p = jwt.verify(String(socket.handshake.auth?.token || ''), config.jwtSecret);
            const { rows: [u] } = await db.query('SELECT id, role FROM users WHERE id = $1', [p.sub]);
            allowed = !!u && (u.role === 'admin' || u.id === t.organizer_id);
          } catch { allowed = false; }
        }
        if (!allowed) return ack && ack({ ok: false });
        socket.join(`t:${slug}`);
        ack && ack({ ok: true });
      } catch { ack && ack({ ok: false }); }
    });
    socket.on('leave', slug => socket.leave(`t:${String(slug)}`));
    socket.on('join-live', () => socket.join('live'));        // every public tournament's live matches
  });
  return io;
}

/** Sends an event to the tournament room (and, for public tournaments, to the global live room). */
function emit(tournament, event, payload) {
  if (!io) return;
  const body = { tournamentId: tournament.id, slug: tournament.slug, ...payload };
  io.to(`t:${tournament.slug}`).emit(event, body);
  if (tournament.is_public) io.to('live').emit(event, body);
}

/** Pushes an event to every open tab of one user. */
function emitUser(userId, event, payload) { if (io) io.to(`u:${userId}`).emit(event, payload); }

const close = () => io && io.close();

module.exports = { init, emit, emitUser, close };
