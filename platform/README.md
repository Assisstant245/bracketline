# Bracketline Platform

Tournament management and live scoring for **local sports and esports tournaments** (schools, colleges, clubs).
Organizers create tournaments and approve team registrations, scorekeepers score the matches they are assigned,
participants register teams and follow results, and everybody else watches a public page that updates live.

> A separate application next to the older Bracketline app (`../server.js`, `../mobile`). It does not touch that app or its data.

| | |
|---|---|
| Frontend | React 19, React Router 7, Tailwind CSS 4, Vite, Socket.IO client |
| Backend | Node.js 22+, Express 5, Socket.IO, JWT, Zod |
| Database | PostgreSQL, plain SQL migrations (`server/migrations`), database `bracketline_platform` created automatically |
| Tests | 69 server tests (engine, API, workflow, real-time) and a 25-step browser test in real Chrome |

## Setup and run (Windows, local)

1. Install Node.js 22.13 or newer and PostgreSQL 14+.
2. Put your PostgreSQL connection in the repository root `.env` (copy `../.env.example`):
   `DATABASE_URL=postgres://postgres:YOUR_PASSWORD@localhost:5432/tournament` (use your real port, for example 5434).
3. Create `server/.env` from `server/.env.example`. At least set the administrator account:
   ```
   ADMIN_EMAIL=admin@example.com
   ADMIN_PASSWORD=choose-a-strong-password
   ```
4. Install, migrate, build, start:
   ```powershell
   cd D:\bracketline\platform
   npm run install:all      # once
   npm run migrate          # creates the database if needed and applies the SQL migrations
   npm run seed             # optional: demo accounts and tournaments
   npm run build            # builds the React app into web/dist
   npm start                # API + website on http://localhost:4000
   ```
   `start.bat` does build + start. For development: `npm run dev:server` (port 4000) and `npm run dev:web` (port 5173).

### Database migrations

```powershell
npm run migrate            # apply every pending migration (also runs automatically when the server starts)
npm run migrate:status     # list applied and pending migrations
```
Migrations are numbered SQL files in `server/migrations/` and recorded in the `schema_migrations` table, so they run once.
`001_baseline.sql` is the original schema; `002_workflow.sql` adds registrations, scorekeepers, notifications, match events,
password resets and the new tournament fields. Existing tournaments and teams are kept (existing participants become *approved* registrations).
To add a change, create `003_something.sql`.

### Environment variables

| Variable | Where | Meaning |
|---|---|---|
| `DATABASE_URL` | root `.env` | PostgreSQL server. The platform uses its own database `bracketline_platform` on it |
| `PLATFORM_DATABASE_URL` | `server/.env` | Use a different database instead |
| `DATABASE_SSL=true` | either | Hosted databases that need SSL |
| `PLATFORM_PORT` | `server/.env` | Default 4000 |
| `JWT_SECRET` | `server/.env` | Generated once into `server/.jwt-secret` when not set |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | `server/.env` | Creates the administrator account on start |
| `APP_URL` | `server/.env` | Base URL used in password-reset links |
| `SMTP_URL`, `MAIL_FROM` | `server/.env` | Optional SMTP for reset e-mails. Without it the link is printed in the server window |
| `CORS_ORIGIN` | `server/.env` | Only if the website is hosted on another origin than the API |

### Deploy to Vercel

The `platform/` folder is configured as one Vercel project: the React site is served as static files and `/api/*` runs
through a Node.js serverless function. In Vercel, set **Root Directory** to `platform`. The checked-in `vercel.json`
sets the install/build commands and SPA route fallback.

Before deploying:

1. Create a PostgreSQL database with a provider such as Neon or Supabase. The database itself must already exist;
   Vercel functions do not create databases or run migrations during requests.
2. Set `PLATFORM_DATABASE_URL` to that database's full connection string, `DATABASE_SSL=true` if its provider requires
   SSL, and a long random `JWT_SECRET`. Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` to create the first admin account.
3. Run the migrations once from a trusted local terminal with `PLATFORM_DATABASE_URL` (and `DATABASE_SSL` if needed)
   set to the same database:
   ```powershell
   npm --prefix platform/server run migrate
   ```
4. Set `VITE_REALTIME_MODE=polling` in Vercel before building. Vercel Functions cannot host the persistent Socket.IO
   server, so the app polls for live scores every 5 seconds and notification counts every 15 seconds.
5. Create and connect a **public Vercel Blob** store to the project. Its environment credentials let image uploads
   persist outside the temporary serverless filesystem.
6. Deploy. Set `APP_URL` to the deployed site URL if password-reset links are used. Configure `SMTP_URL` and `MAIL_FROM`
   to send reset emails.

The API pool is limited to two PostgreSQL connections per warm function instance. For local development, the existing
long-running Node server and Socket.IO behavior remain unchanged.

### Demo logins (after `npm run seed`)

| Role | Email | Password |
|---|---|---|
| Administrator | `admin@bracketline.dev` | `Admin@12345` (from `server/.env` in this setup) |
| Organizer | `demo.organizer@bracketline.dev` | `Demo@12345` |
| Participant | `demo.player@bracketline.dev`, `demo.player2@bracketline.dev` | `Demo@12345` |
| Scorekeeper | `demo.scorekeeper@bracketline.dev` | `Demo@12345` |

The seed creates *College Cricket Championship 2026* (registrations in every state: approved, pending, waitlisted, rejected)
and *Inter-School Cricket Cup* (a live cricket match with a wicket timeline).

## Roles and permissions

| Role | How you get it | Can do |
|---|---|---|
| **Public viewer** | no account | `/explore`, `/tournaments/<slug>`: brackets, live scores, schedule, results, timeline |
| **Participant / team manager** | register | Create teams and players, invite or accept members, join requests, **register a team** and track it, notifications |
| **Scorekeeper** | register | Dashboard of **assigned matches only**; start, score, pause, complete them; live events |
| **Organizer** | **request on the Profile page, an admin approves** | Create and edit own tournaments, approve / reject / waitlist registrations, seeding, bracket, schedule, assign scorekeepers, cancel matches |
| **Admin** | `ADMIN_EMAIL` in `server/.env` | Everything an organizer can do, plus approving organizer requests, changing roles, creating password-reset links |

Nobody can register as organizer or admin: the API refuses it (tested). Permissions are enforced on the server, not only hidden in the UI.

## The registration workflow

1. The organizer creates a tournament (status *Draft* is invisible to the public), sets rules, venue, min/max players per team,
   a deadline, and the **registration type**: organizer adds teams, participants apply, or both. Status *Registration open* opens it.
2. A team manager opens the tournament, picks (or creates) a team and submits. The form checks the roster rules before sending. The registration is **Pending**.
3. The organizer sees it on the dashboard and the *Registrations* tab and chooses **Approve**, **Waitlist** or **Reject** (a reason is required). The team manager is notified.
4. Only **approved** teams are seeded into the bracket. A team can **withdraw**.

Rules enforced by the API: team size within min/max, no second registration of the same team, a player cannot be in two teams of one
tournament unless the organizer allows it, registration closes at the deadline or when the status is changed, capacity is respected, and teams are locked once the deadline passed or the bracket exists.

Tournament statuses: Draft, Registration open, Registration closed, Upcoming, Ongoing, Completed, Cancelled. Ongoing and Completed follow the bracket automatically.

## Live scoring

Open a match as the organizer or its assigned scorekeeper:

- **Cricket:** runs and wickets (126/4), overs (14.2), current innings, which side is batting, and a **wicket dialog** (batter out, how out, bowler, fielder, runs). Fours and sixes go to the timeline.
- **Football:** goals with scorer name, cards, period (first half, half time, second half, extra time, penalties, full time) and a match clock that all viewers see ticking.
- **Basketball:** +1 / +2 / +3, quarter, clock. Other sports (volleyball, table tennis, esports) use flexible points.
- Every viewer gets the match **timeline** and the **score history** (who changed what and when). Matches can be **cancelled with a reason** and restored.

## Notifications

In-app (stored in PostgreSQL, pushed live over Socket.IO, unread badge in the menu): registration submitted / approved / rejected / waitlisted,
team invitations and join requests, scorekeeper added or assigned, match scheduled / rescheduled / starting / finished, tournament completed, organizer request decisions.
There is no mobile push and no e-mail for these (e-mail is only used for password reset).

## Pages

Public: Explore, Public tournament (`/tournaments/<slug>`), Live scores, Login / Register, Forgot / Reset password, 404.
Signed in: Dashboard (organizer, participant and scorekeeper versions), Tournaments list and Create / Edit, Tournament overview, Registrations,
Register a team, Teams, Bracket, Matches, My teams, Create team, Team detail and players, Notifications, Profile, Settings, Admin.

## Project layout

```
platform/
  server/
    migrations/             numbered SQL migrations
    src/engine/bracket.js   pure bracket engine
    src/services/           registrations, tournaments, bracket, matches, notifications...
    src/routes/             REST routes
    src/realtime.js         Socket.IO
    test/                   node:test suites
    scripts/seed.js         demo data through the API
  web/                      React app
  e2e/                      browser end-to-end test (Chrome via puppeteer-core)
```

## Tests

```powershell
npm test        # 69 tests on a throwaway PostgreSQL (never touches your data)
npm run e2e     # drives the real site in Chrome (server running, seed done); creates and then deletes its own data; screenshots in e2e/shots
```
The server tests start a temporary PostgreSQL from `C:\Program Files\PostgreSQL\16\bin` (`PG_BIN` to change). The browser test uses Chrome at its default Windows path (`CHROME_PATH` to change).

## Honest limits and deviations from the brief

- Plain `pg` and `fetch` are used instead of Prisma and Axios (less to install; the SQL migrations replace Prisma migrate).
- There is no `MatchScores` table: scores and live state sit on `matches`, and the timeline in `match_events` / `score_history`.
- Cricket is a live scoreboard with a wicket timeline, **not a ball-by-ball scorecard** (no per-batter and per-bowler tables).
- Notifications are in-app only. Password reset needs SMTP to e-mail the link; otherwise it is printed in the server window or created by an admin.
- Single and double elimination only (no round-robin or third-place match). Seeding uses up/down buttons.
- Uploaded images are stored on the server disk (`server/uploads`).
- The in-memory login rate limiter resets when the server restarts.
