# AGENTS.md

[README.md](README.md) is the map: features, running, deploying, where things are, and the rules for translations.

## Checks

Run both before calling a change done. The `Checks` workflow runs the same on every PR.

- App: `npm test`, then `npm run build` (the build runs the type checker).
- Leaderboard server: `cd worker && npm test && npm run typecheck`.

`npm run test:e2e` screenshots every screen in WebKit (~5 min). Run it after layout or styling changes.

## Shared code

The server in `worker/` imports `src/lib/names.ts`, `src/lib/carrots.ts` and `src/lib/types.ts`. A change to any of them is a server change too: run the server checks too.

## Deploying

A push to `main` deploys both the site (bunnyland.app) and the leaderboard server (api.bunnyland.app) through Cloudflare Workers Builds. Each runs its own tests first and deploys nothing if they fail; the server's `npm run deploy` also applies new files in `worker/migrations/` before the new code goes live, so a migration always lands first. Branches and PRs get a preview build, reported as the `Workers Builds: bunnyland` check. `npm run deploy` uploads the working tree as it stands, uncommitted edits included, so commit first and let `main` deploy.

In `wrangler.toml`, top-level keys like `routes` go above the first `[table]`, or TOML files them under that table.
