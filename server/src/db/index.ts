import { Pool, type QueryResult, type QueryResultRow } from 'pg';
import { getEnv } from '../config/env.js';

export interface DbClient {
  query<T extends QueryResultRow = QueryResultRow>(
    text: string,
    params?: unknown[]
  ): Promise<QueryResult<T>>;
  end?: () => Promise<void>;
}

let activePool: DbClient | null = null;
let dbConnected = false;

export function getPool(): DbClient {
  if (activePool) return activePool;
  const env = getEnv();
  const isLocal =
    env.DATABASE_URL.includes('127.0.0.1') ||
    env.DATABASE_URL.includes('localhost');
  const pool = new Pool({
    connectionString: env.DATABASE_URL,
    ssl: isLocal ? false : { rejectUnauthorized: false },
  });
  activePool = pool;
  return pool;
}

export function setPoolForTests(pool: DbClient): void {
  activePool = pool;
  dbConnected = true;
}

export function isDbConnected(): boolean {
  return dbConnected;
}

export function setDbConnected(connected: boolean): void {
  dbConnected = connected;
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = []
): Promise<QueryResult<T>> {
  return getPool().query<T>(text, params);
}

export async function ensureSchema(): Promise<void> {
  const pool = getPool();

  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      display_name TEXT NOT NULL,
      settings JSONB NOT NULL DEFAULT '{"autoContinue":true,"theme":"dark","preferredLanguages":["hi","en"],"showWhyThisSong":true}'::jsonb,
      onboarding_done BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS tracks (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      clean_title TEXT NOT NULL,
      artist TEXT NOT NULL,
      channel_id TEXT NOT NULL,
      channel_title TEXT NOT NULL,
      thumbnail TEXT NOT NULL DEFAULT '',
      duration_sec INTEGER NOT NULL,
      view_count BIGINT NOT NULL DEFAULT 0,
      yt_tags JSONB NOT NULL DEFAULT '[]'::jsonb,
      mood_tags JSONB NOT NULL DEFAULT '[]'::jsonb,
      language TEXT NOT NULL DEFAULT 'hi',
      energy TEXT NOT NULL DEFAULT 'medium',
      embeddable BOOLEAN NOT NULL DEFAULT TRUE,
      playable BOOLEAN NOT NULL DEFAULT TRUE,
      fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_played_at TIMESTAMPTZ,
      play_count INTEGER NOT NULL DEFAULT 0
    );
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_tracks_playable_views
      ON tracks (playable, embeddable, view_count DESC);
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_tracks_artist
      ON tracks (artist);
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS search_cache (
      query_key TEXT PRIMARY KEY,
      video_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
      fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS quota_ledger (
      date TEXT PRIMARY KEY,
      units_used INTEGER NOT NULL DEFAULT 0,
      calls JSONB NOT NULL DEFAULT '[]'::jsonb
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS co_play (
      from_track_id TEXT NOT NULL,
      to_track_id TEXT NOT NULL,
      weight REAL NOT NULL DEFAULT 1,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (from_track_id, to_track_id)
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS playlists (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      description TEXT,
      is_public BOOLEAN NOT NULL DEFAULT FALSE,
      tracks JSONB NOT NULL DEFAULT '[]'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_playlists_user_updated
      ON playlists (user_id, updated_at DESC);
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS likes (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      track_id TEXT NOT NULL,
      snapshot JSONB NOT NULL,
      liked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (user_id, track_id)
    );
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_likes_user_liked
      ON likes (user_id, liked_at DESC);
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS history (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      track_id TEXT NOT NULL,
      snapshot JSONB NOT NULL,
      mood TEXT,
      played_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      listened_sec INTEGER NOT NULL,
      listened_pct INTEGER NOT NULL DEFAULT 0,
      completed BOOLEAN NOT NULL DEFAULT FALSE,
      skipped BOOLEAN NOT NULL DEFAULT FALSE
    );
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_history_user_played
      ON history (user_id, played_at DESC);
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS refresh_tokens (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TIMESTAMPTZ NOT NULL,
      user_agent TEXT NOT NULL DEFAULT 'unknown',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user
      ON refresh_tokens (user_id);
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS taste_profiles (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      artists JSONB NOT NULL DEFAULT '{}'::jsonb,
      tags JSONB NOT NULL DEFAULT '{}'::jsonb,
      languages JSONB NOT NULL DEFAULT '{}'::jsonb,
      last_decay_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  dbConnected = true;
}
