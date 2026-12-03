'use strict';
const express = require('express');
const { z } = require('zod');
const { parse } = require('../errors');
const { requireAuth } = require('../auth');
const registrations = require('../services/registrations');

const r = express.Router();
r.use(requireAuth);

const reason = z.object({ reason: z.string().trim().max(300).optional() });

/** Every registration of the teams I manage or belong to. */
r.get('/mine', async (req, res) => res.json({ registrations: await registrations.mine(req.user) }));

/** Organizer decisions. A rejection needs a reason; approving puts the team on the official participants list. */
for (const action of ['approve', 'reject', 'waitlist']) {
  r.post(`/:id/${action}`, async (req, res) => {
    const d = parse(reason, req.body);
    await registrations.review(Number(req.params.id), req.user, action, d.reason);
    res.json({ ok: true, status: { approve: 'approved', reject: 'rejected', waitlist: 'waitlisted' }[action] });
  });
}

/** The team manager takes the registration back. */
r.post('/:id/withdraw', async (req, res) => {
  await registrations.withdraw(Number(req.params.id), req.user);
  res.json({ ok: true, status: 'withdrawn' });
});

module.exports = r;
