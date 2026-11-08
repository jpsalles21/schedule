# Schedule

My travel agenda: when I'm free and when I'm busy, for the people at the company.

- **Site:** `schedule.jpsalles.com`
- **Admin:** `admin.schedule.jpsalles.com`
- **Mockups:** https://schedule-mockups-eta.vercel.app ([`mockups/`](mockups/README.md))

## Structure

```text
apps/
  api/      Worker with tRPC and D1 (Drizzle). No public route: it only answers through a service binding.
  web/      Public site. Next.js on Cloudflare via OpenNext. Reads the API on the server.
  admin/    Panel. Next.js on Cloudflare via OpenNext. Proxies /api/trpc to the API.
packages/
  agenda/   The agenda's rules and the terminal: pure functions, React components and styles.
  db/       Drizzle schema and D1 migrations.
config/     Security headers and theme, used by both apps.
mockups/    HTML + Tailwind on Vercel, for discussing the product. Outside the workspaces.
scripts/    First production deploy.
```

## Development

Requires Bun 1.3 and Node 24.

```bash
bun install
cp apps/api/.dev.vars.example apps/api/.dev.vars
bun run db:migrate:local
bun run dev
```

| App   | Address               |
| ----- | --------------------- |
| web   | http://localhost:3100 |
| admin | http://localhost:3101 |
| api   | http://localhost:8791 |

Create the local account at http://localhost:3101/setup, with the e-mail and code from `.dev.vars`.

```bash
bun run typecheck
bun run test
bun run lint
bun run build
```

## Project rules

- **Mockup first.** New features are discussed on the mockup before they are built. The approved one stays in `mockups/` as the reference for the look and the behavior, including the list of commands.
- **Only free or busy, by time, focused on the day.** The site shows one whole day, from 00:00 to 23:59, and whatever isn't busy is free. A busy time can have an optional type (flight, airport or transit), because those can run late. There is no place, city, country or note.
- **Corrections must be instant.** The main job of the admin is to adjust the day in two taps when something ends early or runs late, and anyone with the site open sees the change without reloading.
- **Each person sees times in their own time zone.** Blocks are stored as instants, so the admin doesn't say where they are.
- **Nothing is indexed.** Both apps send `X-Robots-Tag: noindex`, because the agenda is for the people at the company.
- **The API has no public address.** `web` calls it on the server and `admin` proxies to it, always through a service binding.

## How the agenda works

Only busy time is stored, in the `blocks` table: a start, an end and an optional type. Whatever no block covers is free.

- **Blocks are instants.** A "day" only exists on a device, so `@schedule/agenda` reads every block in the viewer's time zone. A block can cross midnight and shows on both days, cut at the edge. That also happens to a same-day block seen from another zone.
- **The rules live in one place.** `packages/agenda` has them as pure functions, and both apps read and change the agenda through them. Its tests run in New York on purpose, because daylight saving is where day arithmetic breaks.
- **Every change is one patch.** A drag, a button and a command all end in `agenda.change({ puts, removes })`, which applies all of it or none. Undoing is the same call the other way round. The API keeps the one rule that protects the data: blocks never overlap.
- **The admin answers first and saves after.** A change shows at once and is saved in the background. If the server refuses it, the screen goes back to what the server has and the history says so.
- **Open pages stay current.** The site asks for the agenda every 30 seconds and when its tab comes back into view, through `/api/agenda`, because the API has no public address.

## Apps and languages

Both the site and the admin install as apps (PWA): each has a manifest, its own icon (`scripts/make-icons.py`) and a service worker in `public/sw.js`. Build files come from the cache. Pages come from the network, and the last copy is kept, so the site still opens offline with the agenda it last saw. The admin never caches the API.

The site speaks English, or Portuguese when the viewer picks it in the title bar or with `lang pt`. The choice stays in the browser (`localStorage`) and is never taken from the device or its region. In Portuguese the commands have Portuguese names too (`agora`, `semana`, `amanhã`). The admin stays in English.

## The command line

Both terminals have a working prompt. It suggests the rest of a line as you type, filled in from what is on screen (`flight` offers the next free hour), and Tab or → takes it. Tab also completes words, ↑ and ↓ walk the history, which each browser keeps, `!!` runs the last command, Ctrl+C drops the line and a typo gets a "did you mean". `help` lists everything.

| Where      | Commands                                                                                                                                                         |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Both       | `now` `when` `week` `free` `busy` `today` `tomorrow` `prev` `next` `day <day>` `month` `date` `history` `clear`                                                  |
| Admin only | `free 11` `free 14-15` `free day` `busy 14-16` `flight 22-6 fri` `flight fri 22:00 to sat 14:00` `busy 1h` `delay 30m` `rm 14` `undo` `redo` `security` `logout` |

A day can be `fri`, `27/11`, `27/11/2026`, `nov 27`, `tomorrow` or `+2`, and a time `14`, `14:30`, `14h` or `14h30`. With digits the day comes first, unless that cannot be a date (`11/27`). Without a day, a command acts on the one on screen. An end before the start, as in `22-6`, is the next morning.

## Admin access

There is no public sign-up or social login. Only the e-mail in `ADMIN_EMAIL` can sign in.

1. The account is created only once at `/setup`, with the setup code (`ADMIN_BOOTSTRAP_SECRET`).
2. The password, stored as a PBKDF2-SHA256 hash, opens a 15-minute provisional session that only reaches the authenticator step.
3. The TOTP code replaces the session token and opens 30 days of access.

| Detail      | How it works                                                                                               |
| ----------- | ---------------------------------------------------------------------------------------------------------- |
| Session     | Random token, stored in the database only as SHA-256, in an `HttpOnly`, `SameSite=Lax` and `Secure` cookie |
| TOTP secret | Encrypted with AES-GCM, using `TOTP_ENCRYPTION_KEY`                                                        |
| Code reuse  | Each 30-second step is good once, enforced by a conditional write in the database                          |
| Recovery    | 10 one-use codes, stored only as hashes                                                                    |
| Abuse       | Turnstile and limits by IP, by e-mail and by code attempt                                                  |

Without the phone and without the recovery codes, the authenticator is reset directly in the database. The next sign-in sets up a new one:

```bash
cd apps/api
bunx wrangler d1 execute schedule --remote --env production --command \
  "UPDATE admins SET totp_secret = NULL, totp_enabled_at = NULL, totp_last_step = NULL; DELETE FROM admin_recovery_codes; DELETE FROM admin_sessions;"
```

## Production

The D1 `schedule` database already exists (region `enam`). The first deploy applies the migration, deploys the three Workers, creates the Turnstile widget and stores the secrets:

```bash
scripts/first-deploy.sh you@example.com
```

For later deploys:

```bash
bun run build
cd apps/api && bun run deploy
cd apps/web && bun run deploy
cd apps/admin && bun run deploy
```

New migrations: `bun run db:generate`, then `bun run db:migrate:production` in `apps/api`, before deploying the API.
