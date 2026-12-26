import { newDb } from 'pg-mem';
import { ensureSchema, query, setPoolForTests, type DbClient } from '../db/index.js';

export async function setupTestPg() {
  const mem = newDb({ autoCreateForeignKeyIndices: true });
  const pgAdapter = mem.adapters.createPg();
  const pool = new pgAdapter.Pool() as unknown as DbClient;
  setPoolForTests(pool);
  await ensureSchema();
  return pool;
}

export async function clearTestTables() {
  await query('DELETE FROM history');
  await query('DELETE FROM likes');
  await query('DELETE FROM playlists');
  await query('DELETE FROM refresh_tokens');
  await query('DELETE FROM taste_profiles');
  await query('DELETE FROM co_play');
  await query('DELETE FROM search_cache');
  await query('DELETE FROM quota_ledger');
  await query('DELETE FROM tracks');
  await query('DELETE FROM users');
}
