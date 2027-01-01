-- PROOF — Supabase / PostgreSQL Migration Schema
-- Creates a dedicated "proof" schema so it never collides with existing tables.

CREATE SCHEMA IF NOT EXISTS proof;

CREATE TABLE IF NOT EXISTS proof.recent_scans (
  chain TEXT NOT NULL,
  address TEXT NOT NULL,
  name TEXT NOT NULL,
  symbol TEXT NOT NULL,
  verification_status TEXT NOT NULL,
  critical_count INTEGER NOT NULL DEFAULT 0,
  high_count INTEGER NOT NULL DEFAULT 0,
  medium_count INTEGER NOT NULL DEFAULT 0,
  price_usd DOUBLE PRECISION,
  liquidity_usd DOUBLE PRECISION,
  scanned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (chain, address)
);

CREATE TABLE IF NOT EXISTS proof.watchlists (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  chain TEXT NOT NULL,
  address TEXT NOT NULL,
  symbol TEXT NOT NULL,
  name TEXT NOT NULL,
  large_transfer_pct DOUBLE PRECISION NOT NULL DEFAULT 1.0,
  alert_ownership BOOLEAN NOT NULL DEFAULT TRUE,
  alert_permissions BOOLEAN NOT NULL DEFAULT TRUE,
  alert_liquidity BOOLEAN NOT NULL DEFAULT TRUE,
  alert_activity BOOLEAN NOT NULL DEFAULT TRUE,
  last_liquidity_usd DOUBLE PRECISION,
  last_owner TEXT,
  last_checked_block BIGINT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, chain, address)
);

CREATE TABLE IF NOT EXISTS proof.telegram_links (
  user_id TEXT PRIMARY KEY,
  chat_id TEXT,
  username TEXT,
  pending_token TEXT UNIQUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS proof.alert_events (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  chain TEXT NOT NULL,
  token_address TEXT NOT NULL,
  token_symbol TEXT NOT NULL,
  severity TEXT NOT NULL,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  detail TEXT NOT NULL,
  tx_hash TEXT,
  block_number BIGINT,
  explorer_url TEXT NOT NULL,
  delivered_telegram BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, event_id)
);

CREATE INDEX IF NOT EXISTS idx_proof_alerts_user ON proof.alert_events (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_proof_watchlists_user ON proof.watchlists (user_id);

CREATE TABLE IF NOT EXISTS proof.accounts (
  user_id TEXT PRIMARY KEY,
  wallet_address TEXT,
  email TEXT,
  auth_method TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS proof.siwe_nonces (
  address TEXT PRIMARY KEY,
  nonce TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS proof.monitor_runs (
  id TEXT PRIMARY KEY,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at TIMESTAMPTZ,
  checked_tokens INTEGER NOT NULL DEFAULT 0,
  new_alerts INTEGER NOT NULL DEFAULT 0,
  telegram_delivered INTEGER NOT NULL DEFAULT 0,
  trigger TEXT NOT NULL
);
