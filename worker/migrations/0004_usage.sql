-- Safe to run twice (IF NOT EXISTS), like 0003.
--
-- How much Bunny Math gets used: per day, how many rounds were finished and sheets printed.
-- Nothing here says who: no player, device or address, only the kind, the language and the
-- level or page. One row per day, kind, language and detail, counted up.
CREATE TABLE IF NOT EXISTS usage_counts (
  day    INTEGER NOT NULL, -- days since 1970-01-01, UTC
  kind   TEXT NOT NULL,    -- quiz | adventure | print | print-page (see USAGE_KINDS in src/index.ts)
  lang   TEXT NOT NULL,    -- the app's language, like en or zh-TW
  detail TEXT NOT NULL,    -- the level id for quiz, adventure and print; the page for print-page
  n      INTEGER NOT NULL,
  PRIMARY KEY (day, kind, lang, detail)
) WITHOUT ROWID;
