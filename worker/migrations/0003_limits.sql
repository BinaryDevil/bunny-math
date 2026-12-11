-- Safe to run twice (every statement is IF NOT EXISTS), so it can also be pasted into the
-- D1 console in the Cloudflare dashboard and still be applied by `npm run db:migrate` later.
--
-- A run is counted only against a ticket the server handed out before it started
-- (POST /runs/start). The time between the ticket and the finished run has to fit the
-- carrots claimed, so a script can't post a top score the moment it makes a player.
CREATE TABLE IF NOT EXISTS run_tickets (
  run_id     TEXT PRIMARY KEY, -- becomes the run's run_id when the run is posted
  player_id  TEXT NOT NULL REFERENCES players (id),
  created_at INTEGER NOT NULL  -- ms since epoch
);

-- For keeping only a player's newest few tickets.
CREATE INDEX IF NOT EXISTS run_tickets_player ON run_tickets (player_id, created_at);
-- For dropping tickets nobody used.
CREATE INDEX IF NOT EXISTS run_tickets_time ON run_tickets (created_at);

-- Daily counts per internet address, so one address can't make thousands of players or runs.
-- `key` is a SHA-256 of the kind of count, the day and the address: the address itself is
-- never stored, and a row is deleted once its day is over.
CREATE TABLE IF NOT EXISTS ip_counts (
  key TEXT PRIMARY KEY,
  day INTEGER NOT NULL, -- days since 1970-01-01, UTC
  n   INTEGER NOT NULL
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS ip_counts_day ON ip_counts (day);

-- Removing a player (see worker/README.md) takes their carrots out of the rank bands too.
-- Delete their runs and tickets first.
CREATE TRIGGER IF NOT EXISTS players_bands_delete AFTER DELETE ON players
WHEN OLD.total > 0
BEGIN
  UPDATE rank_bands SET n = n - 1
   WHERE (level = 0 AND band = OLD.total / 10)
      OR (level = 1 AND band = OLD.total / 1000)
      OR (level = 2 AND band = OLD.total / 100000);
END;
