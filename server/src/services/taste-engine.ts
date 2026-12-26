import type { TrackLanguage, TrackSnapshot } from '@beatbox/shared';
import { TASTE_WEIGHTS } from '@beatbox/shared';
import { query } from '../db/index.js';

export const SCORE_MIN = -20;
export const SCORE_MAX = 100;
export const DAILY_DECAY_FACTOR = 0.98;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function clampScore(value: number): number {
  return Math.max(SCORE_MIN, Math.min(SCORE_MAX, Math.round(value * 100) / 100));
}

export function applyDecayToScore(score: number, elapsedDays: number): number {
  if (elapsedDays <= 0) return clampScore(score);
  return clampScore(score * Math.pow(DAILY_DECAY_FACTOR, elapsedDays));
}

export function applyDecayToMap(
  map: Record<string, number>,
  elapsedDays: number
): Record<string, number> {
  if (elapsedDays <= 0) return { ...map };
  const result: Record<string, number> = {};
  for (const [key, val] of Object.entries(map)) {
    const decayed = applyDecayToScore(val, elapsedDays);
    if (Math.abs(decayed) >= 0.05) {
      result[key] = decayed;
    }
  }
  return result;
}

export function getTopKeys(scores: Record<string, number>, count: number): string[] {
  return Object.entries(scores)
    .filter(([, score]) => score > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, count)
    .map(([k]) => k);
}

export type TasteAction =
  | { type: 'like'; snapshot: TrackSnapshot }
  | { type: 'unlike'; snapshot: TrackSnapshot }
  | { type: 'complete'; snapshot: TrackSnapshot }
  | { type: 'skipEarly'; snapshot: TrackSnapshot; sessionMood?: string }
  | { type: 'addToPlaylist'; snapshot: TrackSnapshot };

export function computeTasteUpdate(
  current: {
    artists: Record<string, number>;
    tags: Record<string, number>;
    languages: Record<string, number>;
    lastDecayAt: Date;
  },
  action: TasteAction,
  now = new Date()
) {
  const elapsedDays = Math.max(
    0,
    (now.getTime() - current.lastDecayAt.getTime()) / MS_PER_DAY
  );
  const artists = applyDecayToMap(current.artists, elapsedDays);
  const tags = applyDecayToMap(current.tags, elapsedDays);
  const languages = applyDecayToMap(current.languages, elapsedDays);

  const artistKey = action.snapshot.artist.trim().toLowerCase();
  const moodTags = action.snapshot.moodTags ?? [];
  const lang = action.snapshot.language;

  if (action.type === 'like') {
    if (artistKey) artists[artistKey] = clampScore((artists[artistKey] ?? 0) + TASTE_WEIGHTS.like);
    for (const t of moodTags) {
      tags[t] = clampScore((tags[t] ?? 0) + TASTE_WEIGHTS.like);
    }
  } else if (action.type === 'unlike') {
    if (artistKey) artists[artistKey] = clampScore((artists[artistKey] ?? 0) + TASTE_WEIGHTS.unlike);
    for (const t of moodTags) {
      tags[t] = clampScore((tags[t] ?? 0) + TASTE_WEIGHTS.unlike);
    }
  } else if (action.type === 'complete') {
    if (artistKey) artists[artistKey] = clampScore((artists[artistKey] ?? 0) + TASTE_WEIGHTS.complete);
    for (const t of moodTags) {
      tags[t] = clampScore((tags[t] ?? 0) + TASTE_WEIGHTS.complete);
    }
    if (lang) {
      languages[lang] = clampScore((languages[lang] ?? 0) + 1);
    }
  } else if (action.type === 'skipEarly') {
    if (artistKey) {
      artists[artistKey] = clampScore((artists[artistKey] ?? 0) + TASTE_WEIGHTS.skipEarlyArtist);
    }
    const moodToPenalize = action.sessionMood?.toLowerCase() || moodTags[0];
    if (moodToPenalize) {
      tags[moodToPenalize] = clampScore(
        (tags[moodToPenalize] ?? 0) + TASTE_WEIGHTS.skipEarlyMood
      );
    }
  } else if (action.type === 'addToPlaylist') {
    if (artistKey) {
      artists[artistKey] = clampScore((artists[artistKey] ?? 0) + TASTE_WEIGHTS.addToPlaylist);
    }
    for (const t of moodTags) {
      tags[t] = clampScore((tags[t] ?? 0) + TASTE_WEIGHTS.addToPlaylist);
    }
  }

  return { artists, tags, languages, lastDecayAt: now };
}

interface TasteRow {
  artists: Record<string, number>;
  tags: Record<string, number>;
  languages: Record<string, number>;
  last_decay_at: Date;
  updated_at: Date;
}

export async function getDecayedTasteProfile(userId: string) {
  const res = await query<TasteRow>(
    'SELECT artists, tags, languages, last_decay_at, updated_at FROM taste_profiles WHERE user_id = $1',
    [userId]
  );
  const doc = res.rows[0];
  if (!doc) return null;

  const now = new Date();
  const lastDecayAt = doc.last_decay_at ? new Date(doc.last_decay_at) : now;
  const elapsedDays = Math.max(0, (now.getTime() - lastDecayAt.getTime()) / MS_PER_DAY);

  return {
    artists: applyDecayToMap(doc.artists ?? {}, elapsedDays),
    tags: applyDecayToMap(doc.tags ?? {}, elapsedDays),
    languages: applyDecayToMap(doc.languages ?? {}, elapsedDays),
    updatedAt: new Date(doc.updated_at),
  };
}

export async function recordTasteAction(
  userId: string,
  action: TasteAction
): Promise<void> {
  const res = await query<TasteRow>(
    'SELECT artists, tags, languages, last_decay_at, updated_at FROM taste_profiles WHERE user_id = $1',
    [userId]
  );
  const existing = res.rows[0];
  const now = new Date();

  const updated = computeTasteUpdate(
    {
      artists: existing?.artists ?? {},
      tags: existing?.tags ?? {},
      languages: existing?.languages ?? {},
      lastDecayAt: existing?.last_decay_at ? new Date(existing.last_decay_at) : now,
    },
    action,
    now
  );

  await query(
    `INSERT INTO taste_profiles (user_id, artists, tags, languages, last_decay_at, updated_at)
     VALUES ($1, $2::jsonb, $3::jsonb, $4::jsonb, $5, $5)
     ON CONFLICT (user_id)
     DO UPDATE SET
       artists = EXCLUDED.artists,
       tags = EXCLUDED.tags,
       languages = EXCLUDED.languages,
       last_decay_at = EXCLUDED.last_decay_at,
       updated_at = EXCLUDED.updated_at`,
    [
      userId,
      JSON.stringify(updated.artists),
      JSON.stringify(updated.tags),
      JSON.stringify(updated.languages),
      updated.lastDecayAt,
    ]
  );
}

export async function seedTasteFromOnboarding(
  userId: string,
  input: {
    languages: TrackLanguage[];
    moods: string[];
    artists?: string[];
  }
): Promise<void> {
  const res = await query<TasteRow>(
    'SELECT artists, tags, languages FROM taste_profiles WHERE user_id = $1',
    [userId]
  );
  const existing = res.rows[0];
  const now = new Date();
  const tags = { ...(existing?.tags ?? {}) };
  const languages = { ...(existing?.languages ?? {}) };
  const artists = { ...(existing?.artists ?? {}) };

  for (const l of input.languages) {
    languages[l] = clampScore(Math.max(languages[l] ?? 0, 10));
  }
  for (const m of input.moods) {
    const key = m.trim().toLowerCase();
    if (key) tags[key] = clampScore(Math.max(tags[key] ?? 0, 10));
  }
  for (const a of input.artists ?? []) {
    const key = a.trim().toLowerCase();
    if (key) artists[key] = clampScore(Math.max(artists[key] ?? 0, 10));
  }

  await query(
    `INSERT INTO taste_profiles (user_id, artists, tags, languages, last_decay_at, updated_at)
     VALUES ($1, $2::jsonb, $3::jsonb, $4::jsonb, $5, $5)
     ON CONFLICT (user_id)
     DO UPDATE SET
       artists = EXCLUDED.artists,
       tags = EXCLUDED.tags,
       languages = EXCLUDED.languages,
       last_decay_at = EXCLUDED.last_decay_at,
       updated_at = EXCLUDED.updated_at`,
    [
      userId,
      JSON.stringify(artists),
      JSON.stringify(tags),
      JSON.stringify(languages),
      now,
    ]
  );
}

export async function resetTasteProfile(userId: string): Promise<void> {
  await query('DELETE FROM taste_profiles WHERE user_id = $1', [userId]);
}
