-- Tracked schema for data/relay.sqlite.
-- The database itself is gitignored because it holds runtime data. This file is
-- the single source of truth: the server applies it on startup and
-- `npm run db:init` applies the exact same statements from the CLI.
-- CREATE ... IF NOT EXISTS keeps any existing rows untouched.

CREATE TABLE IF NOT EXISTS bandwidth_daily (
  guild_id TEXT NOT NULL,
  day TEXT NOT NULL,
  bytes INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, day)
);

CREATE TABLE IF NOT EXISTS guild_passwords (
  guild_id TEXT PRIMARY KEY,
  salt TEXT NOT NULL,
  hash TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1
);
