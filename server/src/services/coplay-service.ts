import { query } from '../db/index.js';

const MAX_COPLAY_WEIGHT = 50;

export async function recordCoPlay(
  fromTrackId: string,
  toTrackId: string
): Promise<void> {
  if (!fromTrackId || !toTrackId || fromTrackId === toTrackId) return;

  await query(
    `INSERT INTO co_play (from_track_id, to_track_id, weight, updated_at)
     VALUES ($1, $2, 1, NOW())
     ON CONFLICT (from_track_id, to_track_id)
     DO UPDATE SET
       weight = LEAST($3, co_play.weight + 1),
       updated_at = NOW()`,
    [fromTrackId, toTrackId, MAX_COPLAY_WEIGHT]
  );
}

export async function getCoPlayBoostMap(
  fromTrackId?: string
): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  if (!fromTrackId) return map;

  const res = await query<{
    to_track_id: string;
    weight: number;
    updated_at: Date;
  }>(
    `SELECT to_track_id, weight, updated_at
     FROM co_play
     WHERE from_track_id = $1
     ORDER BY weight DESC
     LIMIT 30`,
    [fromTrackId]
  );

  const now = Date.now();
  for (const edge of res.rows) {
    const ageDays = Math.max(
      0,
      (now - new Date(edge.updated_at).getTime()) / (24 * 60 * 60 * 1000)
    );
    const decayed = Number(edge.weight) * Math.pow(0.98, ageDays);
    if (decayed > 0.1) {
      map.set(edge.to_track_id, decayed);
    }
  }
  return map;
}
