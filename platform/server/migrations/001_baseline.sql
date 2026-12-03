-- Bracketline platform schema. Safe to run on every start (everything is IF NOT EXISTS).

CREATE TABLE IF NOT EXISTS users (
  id            SERIAL PRIMARY KEY,
  name          TEXT NOT NULL,
  email         TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL CHECK (role IN ('admin', 'organizer', 'participant')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower ON users (lower(email));

CREATE TABLE IF NOT EXISTS tournaments (
  id                      SERIAL PRIMARY KEY,
  slug                    TEXT NOT NULL UNIQUE,                 -- public, shareable URL: /t/<slug>
  organizer_id            INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name                    TEXT NOT NULL,
  description             TEXT NOT NULL DEFAULT '',
  sport                   TEXT NOT NULL,
  custom_game             TEXT,
  logo_url                TEXT,
  banner_url              TEXT,
  format                  TEXT NOT NULL CHECK (format IN ('single', 'double')),
  grand_final_reset       BOOLEAN NOT NULL DEFAULT false,
  participant_type        TEXT NOT NULL DEFAULT 'team' CHECK (participant_type IN ('team', 'individual')),
  start_date              DATE,
  end_date                DATE,
  registration_deadline   TIMESTAMPTZ,
  status                  TEXT NOT NULL DEFAULT 'upcoming'
                          CHECK (status IN ('upcoming', 'registration_open', 'ongoing', 'completed')),
  max_participants        INTEGER NOT NULL DEFAULT 16 CHECK (max_participants BETWEEN 2 AND 128),
  is_public               BOOLEAN NOT NULL DEFAULT true,
  champion_participant_id INTEGER,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tournaments_organizer ON tournaments (organizer_id);
CREATE INDEX IF NOT EXISTS tournaments_status ON tournaments (status);

CREATE TABLE IF NOT EXISTS teams (
  id         SERIAL PRIMARY KEY,
  owner_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  logo_url   TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS teams_owner ON teams (owner_id);

CREATE TABLE IF NOT EXISTS players (
  id            SERIAL PRIMARY KEY,
  team_id       INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,
  in_game_name  TEXT,
  role          TEXT,
  jersey_number INTEGER,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS players_team ON players (team_id);

CREATE TABLE IF NOT EXISTS tournament_participants (
  id            SERIAL PRIMARY KEY,
  tournament_id INTEGER NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
  team_id       INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  seed          INTEGER,
  registered_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tournament_id, team_id)
);
CREATE INDEX IF NOT EXISTS tp_tournament ON tournament_participants (tournament_id);

-- one generated bracket per tournament
CREATE TABLE IF NOT EXISTS brackets (
  id            SERIAL PRIMARY KEY,
  tournament_id INTEGER NOT NULL UNIQUE REFERENCES tournaments(id) ON DELETE CASCADE,
  format        TEXT NOT NULL,
  size          INTEGER NOT NULL,
  generated_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  generated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS matches (
  id             SERIAL PRIMARY KEY,
  tournament_id  INTEGER NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
  bracket_id     INTEGER NOT NULL REFERENCES brackets(id) ON DELETE CASCADE,
  key            TEXT NOT NULL,                 -- W1-0, L2-1, GF1-0 ...
  side           TEXT NOT NULL CHECK (side IN ('W', 'L', 'GF')),
  round          INTEGER NOT NULL,
  pos            INTEGER NOT NULL,
  round_name     TEXT NOT NULL,
  p1_id          INTEGER REFERENCES tournament_participants(id) ON DELETE SET NULL,
  p2_id          INTEGER REFERENCES tournament_participants(id) ON DELETE SET NULL,
  p1_bye         BOOLEAN NOT NULL DEFAULT false,
  p2_bye         BOOLEAN NOT NULL DEFAULT false,
  score1         INTEGER NOT NULL DEFAULT 0,
  score2         INTEGER NOT NULL DEFAULT 0,
  status         TEXT NOT NULL DEFAULT 'upcoming'
                 CHECK (status IN ('upcoming', 'live', 'paused', 'completed', 'cancelled')),
  winner_slot    SMALLINT CHECK (winner_slot IN (1, 2)),
  winner_id      INTEGER REFERENCES tournament_participants(id) ON DELETE SET NULL,
  is_bye         BOOLEAN NOT NULL DEFAULT false,
  fixed          BOOLEAN NOT NULL DEFAULT false,   -- first-round pairing (seeded), never re-derived
  next_win_key   TEXT,
  next_win_slot  SMALLINT,
  next_lose_key  TEXT,
  next_lose_slot SMALLINT,
  scheduled_at   TIMESTAMPTZ,
  venue          TEXT,
  details        TEXT,
  started_at     TIMESTAMPTZ,
  completed_at   TIMESTAMPTZ,
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tournament_id, key)
);
CREATE INDEX IF NOT EXISTS matches_tournament ON matches (tournament_id);
CREATE INDEX IF NOT EXISTS matches_status ON matches (status);
CREATE INDEX IF NOT EXISTS matches_scheduled ON matches (scheduled_at);

-- every start / score change / pause / completion, with who did it
CREATE TABLE IF NOT EXISTS score_history (
  id         SERIAL PRIMARY KEY,
  match_id   INTEGER NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  user_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  event      TEXT NOT NULL,
  score1     INTEGER NOT NULL,
  score2     INTEGER NOT NULL,
  note       TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS score_history_match ON score_history (match_id, id);

CREATE TABLE IF NOT EXISTS activity_log (
  id            SERIAL PRIMARY KEY,
  tournament_id INTEGER NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
  user_id       INTEGER REFERENCES users(id) ON DELETE SET NULL,
  type          TEXT NOT NULL,
  message       TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS activity_tournament ON activity_log (tournament_id, id DESC);
