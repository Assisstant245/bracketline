-- 002: registration approval workflow, scorekeepers, notifications, password reset, sport-specific live scoring.
-- Everything here is additive: existing tournaments, teams, matches and results keep working.

/* ---------- users ---------- */
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('admin', 'organizer', 'participant', 'scorekeeper'));
ALTER TABLE users ADD COLUMN IF NOT EXISTS organization TEXT;

/* ---------- tournaments ---------- */
ALTER TABLE tournaments DROP CONSTRAINT IF EXISTS tournaments_status_check;
ALTER TABLE tournaments ADD CONSTRAINT tournaments_status_check
  CHECK (status IN ('draft', 'registration_open', 'registration_closed', 'upcoming', 'ongoing', 'completed', 'cancelled'));
ALTER TABLE tournaments
  ADD COLUMN IF NOT EXISTS organization_name        TEXT,
  ADD COLUMN IF NOT EXISTS venue                    TEXT,
  ADD COLUMN IF NOT EXISTS rules                    TEXT    NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS min_players              INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS max_players              INTEGER NOT NULL DEFAULT 30,
  ADD COLUMN IF NOT EXISTS registration_type        TEXT    NOT NULL DEFAULT 'both',
  ADD COLUMN IF NOT EXISTS allow_multi_team_players BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS scoring_label            TEXT;
ALTER TABLE tournaments DROP CONSTRAINT IF EXISTS tournaments_registration_type_check;
ALTER TABLE tournaments ADD CONSTRAINT tournaments_registration_type_check CHECK (registration_type IN ('organizer', 'participant', 'both'));
ALTER TABLE tournaments DROP CONSTRAINT IF EXISTS tournaments_player_limits_check;
ALTER TABLE tournaments ADD CONSTRAINT tournaments_player_limits_check CHECK (min_players >= 0 AND max_players >= 1 AND min_players <= max_players);

/* ---------- teams and players ---------- */
ALTER TABLE teams   ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT '';
ALTER TABLE players ADD COLUMN IF NOT EXISTS user_id    INTEGER REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE players ADD COLUMN IF NOT EXISTS is_captain BOOLEAN NOT NULL DEFAULT false;
CREATE UNIQUE INDEX IF NOT EXISTS players_one_captain ON players (team_id) WHERE is_captain;
CREATE INDEX IF NOT EXISTS players_user ON players (user_id);

-- people who belong to a team besides its owner: invitations, join requests and active members
CREATE TABLE IF NOT EXISTS team_members (
  id         SERIAL PRIMARY KEY,
  team_id    INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role       TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('member')),
  status     TEXT NOT NULL CHECK (status IN ('invited', 'requested', 'active')),
  invited_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (team_id, user_id)
);
CREATE INDEX IF NOT EXISTS team_members_user ON team_members (user_id);

/* ---------- tournament registrations (the approval workflow) ---------- */
CREATE TABLE IF NOT EXISTS tournament_registrations (
  id            SERIAL PRIMARY KEY,
  tournament_id INTEGER NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
  team_id       INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  submitted_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'waitlisted', 'withdrawn')),
  reason        TEXT,
  reviewed_by   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at   TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- one live registration per team and tournament (rejected / withdrawn ones may be re-submitted)
CREATE UNIQUE INDEX IF NOT EXISTS registrations_active_unique ON tournament_registrations (tournament_id, team_id)
  WHERE status IN ('pending', 'approved', 'waitlisted');
CREATE INDEX IF NOT EXISTS registrations_tournament ON tournament_registrations (tournament_id, status);
CREATE INDEX IF NOT EXISTS registrations_team ON tournament_registrations (team_id);

-- approved registrations are the official participants (what the bracket is built from)
ALTER TABLE tournament_participants ADD COLUMN IF NOT EXISTS registration_id INTEGER REFERENCES tournament_registrations(id) ON DELETE SET NULL;
INSERT INTO tournament_registrations (tournament_id, team_id, submitted_by, status, created_at)
  SELECT tp.tournament_id, tp.team_id, tp.registered_by, 'approved', tp.created_at FROM tournament_participants tp
  WHERE NOT EXISTS (SELECT 1 FROM tournament_registrations r WHERE r.tournament_id = tp.tournament_id AND r.team_id = tp.team_id);
UPDATE tournament_participants tp SET registration_id = r.id FROM tournament_registrations r
  WHERE r.tournament_id = tp.tournament_id AND r.team_id = tp.team_id AND tp.registration_id IS NULL;

/* ---------- scorekeepers ---------- */
CREATE TABLE IF NOT EXISTS scorekeeper_assignments (
  id            SERIAL PRIMARY KEY,
  tournament_id INTEGER NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
  user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  assigned_by   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tournament_id, user_id)
);
CREATE INDEX IF NOT EXISTS scorekeeper_user ON scorekeeper_assignments (user_id);

/* ---------- matches: scorekeeper, sport-specific live state, cancellation, timeline ---------- */
ALTER TABLE matches
  ADD COLUMN IF NOT EXISTS scorekeeper_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS live           JSONB NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS cancel_reason  TEXT;
CREATE INDEX IF NOT EXISTS matches_scorekeeper ON matches (scorekeeper_id);

CREATE TABLE IF NOT EXISTS match_events (
  id         SERIAL PRIMARY KEY,
  match_id   INTEGER NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  user_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  type       TEXT NOT NULL,
  side       SMALLINT CHECK (side IN (1, 2)),
  label      TEXT,
  detail     JSONB NOT NULL DEFAULT '{}',
  clock      TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS match_events_match ON match_events (match_id, id);

/* ---------- notifications ---------- */
CREATE TABLE IF NOT EXISTS notifications (
  id            SERIAL PRIMARY KEY,
  user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type          TEXT NOT NULL,
  title         TEXT NOT NULL,
  message       TEXT NOT NULL,
  link          TEXT,
  tournament_id INTEGER REFERENCES tournaments(id) ON DELETE CASCADE,
  read_at       TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS notifications_user ON notifications (user_id, id DESC);
CREATE INDEX IF NOT EXISTS notifications_unread ON notifications (user_id) WHERE read_at IS NULL;

/* ---------- accounts: password reset and organizer access requests ---------- */
CREATE TABLE IF NOT EXISTS password_resets (
  id         SERIAL PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at    TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS organizer_requests (
  id           SERIAL PRIMARY KEY,
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  organization TEXT NOT NULL,
  message      TEXT NOT NULL DEFAULT '',
  status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reason       TEXT,
  reviewed_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at  TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS organizer_requests_one_pending ON organizer_requests (user_id) WHERE status = 'pending';
