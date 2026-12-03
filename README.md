# Bracketline

Tournament manager with live scoring: knockout (single / double elimination) and round robin leagues.
Node API + web page + Flutter app (Android, iOS, web), with user accounts, match scheduling and a PostgreSQL database.

## Setup (once)
1. Make sure PostgreSQL is running.
2. Copy `.env.example` to `.env` and put your connection in it:

       DATABASE_URL=postgres://postgres:YOUR_PASSWORD@localhost:5432/bracketline
       ADMIN_KEY=change-me

   The database (`bracketline`) and all tables are created automatically on first start.
   If you used the earlier SQLite version, its accounts and tournaments are imported once from `bracketline.db`
   (or from the very old `data.json`) when the PostgreSQL database is empty.
3. `npm install`

## Run
    node server.js          # Node 22.13+
Open http://localhost:3000/app/ (Flutter web build) or http://localhost:3000 (older web page).

| `.env` variable | Meaning | Default |
|---|---|---|
| `DATABASE_URL` | PostgreSQL connection string (required; or the standard `PGHOST/PGUSER/PGPASSWORD/PGDATABASE` variables) | none |
| `DATABASE_SSL` | `true` for hosted databases that need SSL (Render, Railway, Neon, Supabase) | off |
| `ADMIN_KEY` | superuser key: can edit any tournament; used by the older web page | `admin` |
| `PORT` | server port | 3000 |

Tables: `users`, `sessions`, `tournaments` (JSONB), `events`.

## Demo data
    npm run seed            # adds 5 demo tournaments (login: demo_organizer / demo1234)
    npm run seed:remove     # removes them again
The data is inserted through the normal API, so it also fills the notification log.

## Using the app
- **Anyone** can watch brackets, fixtures, tables and results live (refreshes every ~2.5 s).
- **Register / Log in** to create tournaments. Only the account that created a tournament can score or edit it (the `ADMIN_KEY` holder can edit anything).
- **Formats:** single elimination, double elimination (3+), round robin league (up to 24; win 3, draw 1, ties by goal difference then goals scored).
- **Match schedule:** open a match (organizer) and set date, time and an optional venue. Scheduled matches show their time on the bracket and fixtures, in the Matches tab (sorted by time), and in an "Upcoming matches" strip on the home screen. Followers get an alert when a match is scheduled or rescheduled.
- **Notifications:** tap the bell inside a tournament to follow it. While the app is open you get an alert when one of its matches is scheduled, goes live or finishes. Alerts while the app is closed need real push (Firebase), which is not set up.
- Tournaments imported from older versions have no owner, so any logged-in user can edit them.

## Flutter app (`mobile/`)
    cd mobile
    flutter pub get
    flutter run -d chrome        # web
    flutter run                  # Android / iOS device or emulator
    flutter test                 # engine tests
    npm run build:web            # (from the repo root) builds the web app served at /app/

- Android emulator reaches the PC at `http://10.0.2.2:3000` (default). On a real phone use Menu > Server settings and enter `http://<PC-LAN-IP>:3000`.
- iOS builds need a Mac with Xcode.
- `kotlin.incremental=false` is set in `mobile/android/gradle.properties` to avoid a Windows incremental-cache crash when the project and pub cache are on different drives.

## API (JSON)
`GET /api/health`, `POST /api/register`, `POST /api/login` (returns a token, send it as `Authorization: Bearer <token>`), `POST /api/logout`, `GET /api/me`,
`GET /api/tournaments`, `GET|PUT|DELETE /api/tournaments/:id`, `GET /api/events?since=<id>` (live / final / scheduled events).

## Docker
    npm run build:web
    docker build -t bracketline .
    docker run -p 3000:3000 -e DATABASE_URL=postgres://... -e DATABASE_SSL=true bracketline
