'use strict';
const express = require('express');
const path = require('path'), fs = require('fs');
const cors = require('cors');
const helmet = require('helmet');
const { config } = require('./config');
const { authenticate } = require('./auth');
const { errorHandler, HttpError } = require('./errors');
const db = require('./db');

function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(helmet({ contentSecurityPolicy: false, crossOriginResourcePolicy: false }));
  app.use(cors(config.corsOrigin ? { origin: config.corsOrigin.split(',') } : undefined));
  app.use(express.json({ limit: '200kb' }));
  app.use(authenticate);

  const api = express.Router();
  api.get('/health', async (_req, res) => { await db.query('SELECT 1'); res.json({ ok: true, db: 'postgres' }); });
  api.use('/auth', require('./routes/auth'));
  api.use('/admin', require('./routes/admin'));
  api.use('/tournaments', require('./routes/tournaments'));
  api.use('/registrations', require('./routes/registrations'));
  api.use('/teams', require('./routes/teams').teams);
  api.use('/players', require('./routes/teams').players);
  api.use('/team-members', require('./routes/teams').members);
  api.use('/matches', require('./routes/matches'));
  api.use('/notifications', require('./routes/notifications'));
  api.use('/public', require('./routes/public'));
  api.use('/dashboard', require('./routes/dashboard'));
  api.use('/uploads', require('./routes/uploads'));
  api.use((_req, _res, next) => next(new HttpError(404, 'not_found', 'Unknown API route')));
  app.use('/api', api);

  app.use('/uploads', express.static(config.uploadsDir, { maxAge: '7d', index: false }));

  // the built React app (single page app: unknown paths fall back to index.html so /t/<slug> works on refresh)
  const index = path.join(config.webDist, 'index.html');
  if (fs.existsSync(index)) {
    app.use(express.static(config.webDist, { index: false, maxAge: '1h' }));
    app.use((req, res, next) => (req.method === 'GET' && !req.path.startsWith('/socket.io') ? res.sendFile(index) : next()));
  }
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
