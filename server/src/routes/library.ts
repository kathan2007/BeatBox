import crypto from 'node:crypto';
import type { PlaylistTrackItem, TrackSnapshot } from '@beatbox/shared';
import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db/index.js';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { recordCoPlay } from '../services/coplay-service.js';
import { recordTasteAction } from '../services/taste-engine.js';
import { sendSuccess } from '../utils/response.js';
import { paginationQuerySchema, trackSnapshotInputSchema } from '../utils/schemas.js';

const likeBodySchema = z.object({
  snapshot: trackSnapshotInputSchema,
});

const historyBodySchema = z.object({
  trackId: z.string().trim().min(1),
  snapshot: trackSnapshotInputSchema,
  mood: z.string().trim().max(40).optional(),
  listenedSec: z.coerce.number().min(0).max(86400),
  listenedPct: z.coerce.number().min(0).max(100).default(0),
  completed: z.boolean().default(false),
  skipped: z.boolean().default(false),
  previousTrackId: z.string().trim().optional(),
});

const importBodySchema = z.object({
  likes: z
    .array(
      z.object({
        trackId: z.string().min(1),
        snapshot: trackSnapshotInputSchema,
        likedAt: z.string().optional(),
      })
    )
    .max(2000)
    .default([]),
  playlists: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(100),
        description: z.string().trim().max(300).optional(),
        isPublic: z.boolean().default(false),
        tracks: z
          .array(
            z.object({
              trackId: z.string().min(1),
              snapshot: trackSnapshotInputSchema,
              addedAt: z.string().optional(),
            })
          )
          .max(1000)
          .default([]),
      })
    )
    .max(200)
    .default([]),
  history: z
    .array(
      z.object({
        trackId: z.string().min(1),
        snapshot: trackSnapshotInputSchema,
        mood: z.string().optional(),
        playedAt: z.string().optional(),
        listenedSec: z.number().min(0).default(0),
        listenedPct: z.number().min(0).max(100).default(0),
        completed: z.boolean().default(false),
        skipped: z.boolean().default(false),
      })
    )
    .max(1000)
    .optional(),
});

interface LikeRow {
  track_id: string;
  snapshot: TrackSnapshot;
  liked_at: Date;
}

interface HistoryRow {
  id: string;
  track_id: string;
  snapshot: TrackSnapshot;
  mood: string | null;
  played_at: Date;
  listened_sec: number;
  listened_pct: number;
  completed: boolean;
  skipped: boolean;
}

export function createLibraryRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/likes', async (req: AuthenticatedRequest, res, next) => {
    try {
      const { limit, offset } = paginationQuerySchema.parse(req.query);
      const [docsRes, countRes] = await Promise.all([
        query<LikeRow>(
          'SELECT track_id, snapshot, liked_at FROM likes WHERE user_id = $1 ORDER BY liked_at DESC LIMIT $2 OFFSET $3',
          [req.userId, limit, offset]
        ),
        query<{ total: string }>(
          'SELECT COUNT(*)::text AS total FROM likes WHERE user_id = $1',
          [req.userId]
        ),
      ]);
      sendSuccess(res, {
        likes: docsRes.rows.map((d) => ({
          trackId: d.track_id,
          snapshot: d.snapshot,
          likedAt: new Date(d.liked_at).toISOString(),
        })),
        total: Number(countRes.rows[0]?.total ?? 0),
        limit,
        offset,
      });
    } catch (err) {
      next(err);
    }
  });

  router.put('/likes/:trackId', async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = likeBodySchema.parse(req.body);
      const trackId = Array.isArray(req.params.trackId)
        ? req.params.trackId[0]
        : req.params.trackId;

      const existing = await query<LikeRow>(
        'SELECT track_id, snapshot, liked_at FROM likes WHERE user_id = $1 AND track_id = $2',
        [req.userId, trackId]
      );

      if (existing.rows.length === 0) {
        const inserted = await query<LikeRow>(
          `INSERT INTO likes (user_id, track_id, snapshot, liked_at)
           VALUES ($1, $2, $3::jsonb, NOW())
           RETURNING track_id, snapshot, liked_at`,
          [req.userId, trackId, JSON.stringify(parsed.snapshot)]
        );
        await recordTasteAction(req.userId!, {
          type: 'like',
          snapshot: parsed.snapshot,
        });
        const row = inserted.rows[0];
        sendSuccess(res, {
          like: {
            trackId: row.track_id,
            snapshot: row.snapshot,
            likedAt: new Date(row.liked_at).toISOString(),
          },
          alreadyLiked: false,
        });
        return;
      }

      const row = existing.rows[0];
      sendSuccess(res, {
        like: {
          trackId: row.track_id,
          snapshot: row.snapshot,
          likedAt: new Date(row.liked_at).toISOString(),
        },
        alreadyLiked: true,
      });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/likes/:trackId', async (req: AuthenticatedRequest, res, next) => {
    try {
      const trackId = Array.isArray(req.params.trackId)
        ? req.params.trackId[0]
        : req.params.trackId;
      const deleted = await query<{ snapshot: TrackSnapshot }>(
        'DELETE FROM likes WHERE user_id = $1 AND track_id = $2 RETURNING snapshot',
        [req.userId, trackId]
      );
      if (deleted.rows[0]) {
        await recordTasteAction(req.userId!, {
          type: 'unlike',
          snapshot: deleted.rows[0].snapshot,
        });
      }
      sendSuccess(res, { unliked: deleted.rows.length > 0 });
    } catch (err) {
      next(err);
    }
  });

  router.get('/history', async (req: AuthenticatedRequest, res, next) => {
    try {
      const { limit, offset } = paginationQuerySchema.parse(req.query);
      const [docsRes, countRes] = await Promise.all([
        query<HistoryRow>(
          'SELECT * FROM history WHERE user_id = $1 ORDER BY played_at DESC LIMIT $2 OFFSET $3',
          [req.userId, limit, offset]
        ),
        query<{ total: string }>(
          'SELECT COUNT(*)::text AS total FROM history WHERE user_id = $1',
          [req.userId]
        ),
      ]);
      sendSuccess(res, {
        history: docsRes.rows.map((d) => ({
          id: d.id,
          trackId: d.track_id,
          snapshot: d.snapshot,
          mood: d.mood ?? undefined,
          playedAt: new Date(d.played_at).toISOString(),
          listenedSec: d.listened_sec,
          listenedPct: d.listened_pct,
          completed: d.completed,
          skipped: d.skipped,
        })),
        total: Number(countRes.rows[0]?.total ?? 0),
        limit,
        offset,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/history', async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = historyBodySchema.parse(req.body);
      const isCompleted = parsed.completed || parsed.listenedPct >= 80;
      const isSkippedEarly =
        !isCompleted && (parsed.skipped || parsed.listenedSec < 20);

      const id = crypto.randomUUID();
      const inserted = await query<HistoryRow>(
        `INSERT INTO history (
           id, user_id, track_id, snapshot, mood, played_at,
           listened_sec, listened_pct, completed, skipped
         ) VALUES ($1, $2, $3, $4::jsonb, $5, NOW(), $6, $7, $8, $9)
         RETURNING *`,
        [
          id,
          req.userId,
          parsed.trackId,
          JSON.stringify(parsed.snapshot),
          parsed.mood ?? null,
          Math.round(parsed.listenedSec),
          Math.round(parsed.listenedPct),
          isCompleted,
          isSkippedEarly,
        ]
      );

      await query(
        'UPDATE tracks SET play_count = play_count + 1, last_played_at = NOW() WHERE id = $1',
        [parsed.trackId]
      );

      if (isCompleted) {
        await recordTasteAction(req.userId!, {
          type: 'complete',
          snapshot: parsed.snapshot,
        });
        if (parsed.previousTrackId) {
          await recordCoPlay(parsed.previousTrackId, parsed.trackId);
        }
      } else if (isSkippedEarly) {
        await recordTasteAction(req.userId!, {
          type: 'skipEarly',
          snapshot: parsed.snapshot,
          sessionMood: parsed.mood,
        });
      }

      const row = inserted.rows[0];
      sendSuccess(
        res,
        {
          entry: {
            id: row.id,
            trackId: row.track_id,
            snapshot: row.snapshot,
            mood: row.mood ?? undefined,
            playedAt: new Date(row.played_at).toISOString(),
            listenedSec: row.listened_sec,
            listenedPct: row.listened_pct,
            completed: row.completed,
            skipped: row.skipped,
          },
        },
        201
      );
    } catch (err) {
      next(err);
    }
  });

  router.post('/library/import', async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = importBodySchema.parse(req.body);
      const userId = req.userId!;

      let importedLikes = 0;
      for (const like of parsed.likes) {
        const exists = await query(
          'SELECT 1 FROM likes WHERE user_id = $1 AND track_id = $2',
          [userId, like.trackId]
        );
        if (exists.rows.length === 0) {
          await query(
            `INSERT INTO likes (user_id, track_id, snapshot, liked_at)
             VALUES ($1, $2, $3::jsonb, $4)`,
            [
              userId,
              like.trackId,
              JSON.stringify(like.snapshot),
              like.likedAt ? new Date(like.likedAt) : new Date(),
            ]
          );
          importedLikes++;
        }
      }

      let importedPlaylists = 0;
      for (const pl of parsed.playlists) {
        const existingRes = await query<{ id: string; tracks: PlaylistTrackItem[] }>(
          'SELECT id, tracks FROM playlists WHERE user_id = $1 AND name = $2',
          [userId, pl.name]
        );
        if (existingRes.rows.length === 0) {
          const seenTrackIds = new Set<string>();
          const uniqueTracks: PlaylistTrackItem[] = [];
          for (const t of pl.tracks) {
            if (!seenTrackIds.has(t.trackId)) {
              seenTrackIds.add(t.trackId);
              uniqueTracks.push({
                trackId: t.trackId,
                snapshot: t.snapshot,
                addedAt: t.addedAt ?? new Date().toISOString(),
              });
            }
          }
          await query(
            `INSERT INTO playlists (id, user_id, name, description, is_public, tracks)
             VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
            [
              crypto.randomUUID(),
              userId,
              pl.name,
              pl.description ?? null,
              pl.isPublic,
              JSON.stringify(uniqueTracks),
            ]
          );
          importedPlaylists++;
        } else {
          const existing = existingRes.rows[0];
          const existingTracks = existing.tracks ?? [];
          const existingIds = new Set(existingTracks.map((t) => t.trackId));
          const merged = [...existingTracks];
          let changed = false;
          for (const t of pl.tracks) {
            if (!existingIds.has(t.trackId)) {
              existingIds.add(t.trackId);
              merged.push({
                trackId: t.trackId,
                snapshot: t.snapshot,
                addedAt: t.addedAt ?? new Date().toISOString(),
              });
              changed = true;
            }
          }
          if (changed) {
            await query(
              'UPDATE playlists SET tracks = $1::jsonb, updated_at = NOW() WHERE id = $2',
              [JSON.stringify(merged), existing.id]
            );
          }
        }
      }

      let importedHistory = 0;
      if (parsed.history && parsed.history.length > 0) {
        for (const h of parsed.history) {
          const playedAt = h.playedAt ? new Date(h.playedAt) : new Date();
          const exists = await query(
            'SELECT id FROM history WHERE user_id = $1 AND track_id = $2 AND played_at = $3',
            [userId, h.trackId, playedAt]
          );
          if (exists.rows.length === 0) {
            await query(
              `INSERT INTO history (
                 id, user_id, track_id, snapshot, mood, played_at,
                 listened_sec, listened_pct, completed, skipped
               ) VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7, $8, $9, $10)`,
              [
                crypto.randomUUID(),
                userId,
                h.trackId,
                JSON.stringify(h.snapshot),
                h.mood ?? null,
                playedAt,
                Math.round(h.listenedSec),
                Math.round(h.listenedPct),
                h.completed,
                h.skipped,
              ]
            );
            importedHistory++;
          }
        }
      }

      sendSuccess(res, {
        importedLikes,
        importedPlaylists,
        importedHistory,
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/library/export', async (req: AuthenticatedRequest, res, next) => {
    try {
      const userId = req.userId!;
      const [likesRes, playlistsRes, historyRes] = await Promise.all([
        query<LikeRow>(
          'SELECT track_id, snapshot, liked_at FROM likes WHERE user_id = $1 ORDER BY liked_at DESC',
          [userId]
        ),
        query<{
          name: string;
          description: string | null;
          is_public: boolean;
          tracks: PlaylistTrackItem[];
        }>(
          'SELECT name, description, is_public, tracks FROM playlists WHERE user_id = $1 ORDER BY updated_at DESC',
          [userId]
        ),
        query<HistoryRow>(
          'SELECT * FROM history WHERE user_id = $1 ORDER BY played_at DESC LIMIT 200',
          [userId]
        ),
      ]);

      sendSuccess(res, {
        version: 1 as const,
        exportedAt: new Date().toISOString(),
        likes: likesRes.rows.map((l) => ({
          trackId: l.track_id,
          snapshot: l.snapshot,
          likedAt: new Date(l.liked_at).toISOString(),
        })),
        playlists: playlistsRes.rows.map((p) => ({
          name: p.name,
          description: p.description ?? undefined,
          isPublic: p.is_public,
          tracks: (p.tracks ?? []).map((t) => ({
            trackId: t.trackId,
            snapshot: t.snapshot,
            addedAt: t.addedAt,
          })),
        })),
        history: historyRes.rows.map((h) => ({
          trackId: h.track_id,
          snapshot: h.snapshot,
          mood: h.mood ?? undefined,
          playedAt: new Date(h.played_at).toISOString(),
          listenedSec: h.listened_sec,
          listenedPct: h.listened_pct,
          completed: h.completed,
          skipped: h.skipped,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
