# Bunny API

The server for the Bunny games, starting with Bunny Math. One Worker and one database
(`bunny-collection`) serve them all, so a player keeps one name across every game.

A Cloudflare Worker with a D1 (SQLite) database. It keeps each player's all-time carrot total
and serves the leaderboard. The app calls it from the browser.

## Deploy

It's live at `https://api.bunnyland.app`, with the `bunny-collection` database already made.
The old `https://bunny-api.bunny-api.workers.dev` address still works, but only for copies of the
app opened before the move: mainland China blocks every `workers.dev` address, so the app must use
`api.bunnyland.app`. Both are set in `wrangler.toml`.

Cloudflare deploys it on every push to `main` (Workers Builds, set up in the dashboard under
**Workers & Pages → bunny-api → Settings → Builds**, root directory `worker`). The deploy command
there must be `npm run deploy`, which runs, in order:

1. the tests and the type check, so a failing change never goes live;
2. `npm run db:migrate`, which applies any new file in `migrations/` to the live database;
3. `wrangler deploy`.

So a migration is always in the database before the code that needs it. The build's API token
needs **D1 edit** permission for step 2; if a deploy fails there, add it to the token Cloudflare
made for the build.

By hand, from this `worker/` folder: `npm install`, `npx wrangler login` once, then `npm run deploy`.

Check it's up: open `<worker URL>/health`; it should say `{"ok":true}`.

The app finds the server through `VITE_LEADERBOARD_URL` in the root `.env.production`. Change it
there if the server's address ever changes.

**Sites allowed to call it** are listed in `ALLOWED_ORIGINS` in `wrangler.toml` (now bunnyland.app,
www.bunnyland.app, the old GitHub Pages address, and localhost). When a game moves to a new
address, add its origin (like `https://example.com`, no trailing slash) and run `npm run deploy`
again. Otherwise browsers on the new site can't reach the server. Games under bunnyland.app paths,
like `bunnyland.app/music/`, share the `https://bunnyland.app` origin and need nothing new.

**Starting over on another Cloudflare account:** run `npx wrangler d1 create bunny-collection`,
put the `database_id` it prints into `wrangler.toml`, then follow the steps above. Point
`VITE_LEADERBOARD_URL` at the URL `npm run deploy` prints.

## Develop

- `npm test` runs the tests in the Workers runtime with a local D1. No Cloudflare account needed.
- `npm run typecheck`
- `npx wrangler d1 migrations apply bunny-collection --local`, then `npm run dev`, runs the
  server at `http://localhost:8787` with a local database.

## API

All JSON. Authenticated calls send `Authorization: Bearer <secret>`.

| Call | Answer |
| --- | --- |
| `POST /players` `{}` | `201 {id, secret, name: {emoji, adj, noun}, display}` |
| `PUT /players/:id/name` `{emoji, adj, noun}` | `200 {name, display}`; `400 invalid_name`, `409 name_taken`, `401 unauthorized` |
| `POST /runs/start` `{playerId}` | `201 {runId}`: a ticket for the next run; `401 unauthorized` |
| `POST /runs` `{runId, playerId, code, level, carrots}` | `200 {total, rank}`; `400 bad_run`, `400 no_ticket`, `400 too_fast`, `401 unauthorized`, `409 run_id_taken`, `429 too_many_runs` |
| `GET /leaderboard?player=<id>` | `200 {top, me, near}`, entries are `{rank, display, total}` |
| `POST /events` `{kind, lang, detail}` | `204`: one more round or print for the usage counts (below); `400 bad_event` |
| `GET /health` | `200 {ok: true}` |

Names are unique by adjective + noun. Only a hash of each secret is stored. A player can post at
most 40 runs in any 24 hours, and a repeated `runId` counts once.

Any write can also answer `429 slow_down` (with `Retry-After`) when one address sends too many at once.

## Keeping the board fair

Scores come from the player's device, so the server can't check every answer. It makes faking
them slow and small instead:

- **Run tickets.** A run's `runId` must be a ticket from `POST /runs/start`, for that player, at most
  30 days old, and used once. The app fetches one when an Adventure starts, and the next one right
  after a run, so a run played offline still counts. A player holds at most 3 unused tickets.
- **Minimum play time.** The time from the ticket to the post must be at least
  `60 s × carrots ÷ the most carrots a run at that level can earn` (`FULL_RUN_MS` and `minRunMs`
  in `src/index.ts`). A top run needs at least 30 right answers, so 60 s is faster than any child
  plays, and a short lost run needs only a few seconds.
- **Per address, per day:** at most 50 new players and 400 runs (`PLAYERS_PER_IP_PER_DAY`,
  `RUNS_PER_IP_PER_DAY`). The counts are kept under a hash of the day and the address, never the
  address itself, and dropped when the day is over.
- **Bursts:** at most 120 writes a minute from one address (`WRITE_LIMIT` in `wrangler.toml`,
  Cloudflare's rate limiter).

**Removing a player** (say, an obviously fake score): find their id, then delete their runs,
tickets and the player. A trigger takes their carrots out of everyone else's rank.

```sh
npx wrangler d1 execute bunny-collection --remote --command "SELECT id, total FROM players WHERE adj = 'Bouncy' AND noun = 'Otter'"
npx wrangler d1 execute bunny-collection --remote --command "DELETE FROM runs WHERE player_id = 'ID'; DELETE FROM run_tickets WHERE player_id = 'ID'; DELETE FROM players WHERE id = 'ID'"
```

## Usage counts

To see whether Bunny Math gets used, the app counts, per day, the rounds finished and sheets
printed (`POST /events`, table `usage_counts`). A count carries only its kind, the app's language
and a detail, nothing about the child or the device:

| kind | when | detail |
| --- | --- | --- |
| `quiz` | a quiz round ends | level id |
| `adventure` | an Adventure ends | level id |
| `print` | the game's worksheet maker prints | level id |
| `print-page` | a worksheet page on the site prints | the page, like `7-times-table` |

Browsers send it with `sendBeacon` as `text/plain`, so it needs no CORS preflight. One address adds at
most 500 a day (`EVENTS_PER_IP_PER_DAY`); past that they're dropped quietly.

```sh
# The last 30 days, by kind
npx wrangler d1 execute bunny-collection --remote --command "SELECT date(day * 86400, 'unixepoch') AS day, kind, SUM(n) AS n FROM usage_counts WHERE day >= CAST(strftime('%s','now') AS INTEGER) / 86400 - 30 GROUP BY day, kind ORDER BY day, kind"
# By language
npx wrangler d1 execute bunny-collection --remote --command "SELECT lang, kind, SUM(n) AS n FROM usage_counts GROUP BY lang, kind ORDER BY n DESC"
```

The same queries work in the D1 console in the Cloudflare dashboard (without the `npx` line around them).
