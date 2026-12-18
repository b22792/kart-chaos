-- Production database schema for Kart Chaos.
-- The bundled Node server uses a JSON file for zero-dependency local runs.
-- Use this schema when deploying the leaderboard/profile API on Postgres/MySQL.

CREATE TABLE IF NOT EXISTS pilot_profiles (
  guest_id      VARCHAR(64) PRIMARY KEY,
  coins         INTEGER NOT NULL DEFAULT 0,
  best_score    INTEGER NOT NULL DEFAULT 0,
  best_seconds  INTEGER NOT NULL DEFAULT 0,
  hull_level    INTEGER NOT NULL DEFAULT 0,
  engine_level  INTEGER NOT NULL DEFAULT 0,
  magnet_level  INTEGER NOT NULL DEFAULT 0,
  greed_level   INTEGER NOT NULL DEFAULT 0,
  updated_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS leaderboard_scores (
  id          BIGINT PRIMARY KEY,
  pilot_name  VARCHAR(16) NOT NULL,
  score       INTEGER NOT NULL,
  kills       INTEGER NOT NULL DEFAULT 0,
  seconds     INTEGER NOT NULL DEFAULT 0,
  pilot_level INTEGER NOT NULL DEFAULT 1,
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_leaderboard_score ON leaderboard_scores (score DESC);
