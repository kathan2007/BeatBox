import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { HistoryModel } from '../models/History.js';
import { LikeModel } from '../models/Like.js';
import { PlaylistModel } from '../models/Playlist.js';
import { TrackModel } from '../models/Track.js';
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

export function createLibraryRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/likes', async (req: AuthenticatedRequest, res, next) => {
    try {
      const { limit, offset } = paginationQuerySchema.parse(req.query);
      const [docs, total] = await Promise.all([
        LikeModel.find({ userId: req.userId })
          .sort({ likedAt: -1 })
          .skip(offset)
          .limit(limit)
          .lean(),
        LikeModel.countDocuments({ userId: req.userId }),
      ]);
      sendSuccess(res, {
        likes: docs.map((d) => ({
          trackId: d.trackId,
          snapshot: d.snapshot,
          likedAt: d.likedAt.toISOString(),
        })),
        total,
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
      const trackId = req.params.trackId;
      const existing = await LikeModel.findOne({ userId: req.userId, trackId });
      if (!existing) {
        const created = await LikeModel.create({
          userId: req.userId,
          trackId,
          snapshot: parsed.snapshot,
          likedAt: new Date(),
        });
        await recordTasteAction(req.userId!, {
          type: 'like',
          snapshot: parsed.snapshot,
        });
        sendSuccess(res, {
          like: {
            trackId: created.trackId,
            snapshot: created.snapshot,
            likedAt: created.likedAt.toISOString(),
          },
          alreadyLiked: false,
        });
        return;
      }

      sendSuccess(res, {
        like: {
          trackId: existing.trackId,
          snapshot: existing.snapshot,
          likedAt: existing.likedAt.toISOString(),
        },
        alreadyLiked: true,
      });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/likes/:trackId', async (req: AuthenticatedRequest, res, next) => {
    try {
      const deleted = await LikeModel.findOneAndDelete({
        userId: req.userId,
        trackId: req.params.trackId,
      });
      if (deleted) {
        await recordTasteAction(req.userId!, {
          type: 'unlike',
          snapshot: deleted.snapshot,
        });
      }
      sendSuccess(res, { unliked: Boolean(deleted) });
    } catch (err) {
      next(err);
    }
  });

  router.get('/history', async (req: AuthenticatedRequest, res, next) => {
    try {
      const { limit, offset } = paginationQuerySchema.parse(req.query);
      const [docs, total] = await Promise.all([
        HistoryModel.find({ userId: req.userId })
          .sort({ playedAt: -1 })
          .skip(offset)
          .limit(limit)
          .lean(),
        HistoryModel.countDocuments({ userId: req.userId }),
      ]);
      sendSuccess(res, {
        history: docs.map((d) => ({
          id: d._id.toString(),
          trackId: d.trackId,
          snapshot: d.snapshot,
          mood: d.mood,
          playedAt: d.playedAt.toISOString(),
          listenedSec: d.listenedSec,
          listenedPct: d.listenedPct,
          completed: d.completed,
          skipped: d.skipped,
        })),
        total,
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

      const entry = await HistoryModel.create({
        userId: req.userId,
        trackId: parsed.trackId,
        snapshot: parsed.snapshot,
        mood: parsed.mood,
        listenedSec: parsed.listenedSec,
        listenedPct: parsed.listenedPct,
        completed: isCompleted,
        skipped: isSkippedEarly,
        playedAt: new Date(),
      });

      await TrackModel.findByIdAndUpdate(parsed.trackId, {
        $inc: { playCount: 1 },
        $set: { lastPlayedAt: new Date() },
      });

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

      sendSuccess(
        res,
        {
          entry: {
            id: entry._id.toString(),
            trackId: entry.trackId,
            snapshot: entry.snapshot,
            mood: entry.mood,
            playedAt: entry.playedAt.toISOString(),
            listenedSec: entry.listenedSec,
            listenedPct: entry.listenedPct,
            completed: entry.completed,
            skipped: entry.skipped,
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
        const resUpsert = await LikeModel.updateOne(
          { userId, trackId: like.trackId },
          {
            $setOnInsert: {
              userId,
              trackId: like.trackId,
              snapshot: like.snapshot,
              likedAt: like.likedAt ? new Date(like.likedAt) : new Date(),
            },
          },
          { upsert: true }
        );
        if (resUpsert.upsertedCount > 0) importedLikes++;
      }

      let importedPlaylists = 0;
      for (const pl of parsed.playlists) {
        const existing = await PlaylistModel.findOne({ userId, name: pl.name });
        if (!existing) {
          const seenTrackIds = new Set<string>();
          const uniqueTracks = [];
          for (const t of pl.tracks) {
            if (!seenTrackIds.has(t.trackId)) {
              seenTrackIds.add(t.trackId);
              uniqueTracks.push({
                trackId: t.trackId,
                snapshot: t.snapshot,
                addedAt: t.addedAt ? new Date(t.addedAt) : new Date(),
              });
            }
          }
          await PlaylistModel.create({
            userId,
            name: pl.name,
            description: pl.description,
            isPublic: pl.isPublic,
            tracks: uniqueTracks,
          });
          importedPlaylists++;
        } else {
          const existingIds = new Set(existing.tracks.map((t) => t.trackId));
          let changed = false;
          for (const t of pl.tracks) {
            if (!existingIds.has(t.trackId)) {
              existingIds.add(t.trackId);
              existing.tracks.push({
                trackId: t.trackId,
                snapshot: t.snapshot,
                addedAt: t.addedAt ? new Date(t.addedAt) : new Date(),
              });
              changed = true;
            }
          }
          if (changed) await existing.save();
        }
      }

      let importedHistory = 0;
      if (parsed.history && parsed.history.length > 0) {
        for (const h of parsed.history) {
          const playedAt = h.playedAt ? new Date(h.playedAt) : new Date();
          const exists = await HistoryModel.findOne({
            userId,
            trackId: h.trackId,
            playedAt,
          }).lean();
          if (!exists) {
            await HistoryModel.create({
              userId,
              trackId: h.trackId,
              snapshot: h.snapshot,
              mood: h.mood,
              playedAt,
              listenedSec: h.listenedSec,
              listenedPct: h.listenedPct,
              completed: h.completed,
              skipped: h.skipped,
            });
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
      const [likes, playlists, history] = await Promise.all([
        LikeModel.find({ userId }).sort({ likedAt: -1 }).lean(),
        PlaylistModel.find({ userId }).sort({ updatedAt: -1 }).lean(),
        HistoryModel.find({ userId }).sort({ playedAt: -1 }).limit(200).lean(),
      ]);

      sendSuccess(res, {
        version: 1 as const,
        exportedAt: new Date().toISOString(),
        likes: likes.map((l) => ({
          trackId: l.trackId,
          snapshot: l.snapshot,
          likedAt: l.likedAt.toISOString(),
        })),
        playlists: playlists.map((p) => ({
          name: p.name,
          description: p.description,
          isPublic: p.isPublic,
          tracks: p.tracks.map((t) => ({
            trackId: t.trackId,
            snapshot: t.snapshot,
            addedAt: t.addedAt instanceof Date ? t.addedAt.toISOString() : String(t.addedAt),
          })),
        })),
        history: history.map((h) => ({
          trackId: h.trackId,
          snapshot: h.snapshot,
          mood: h.mood,
          playedAt: h.playedAt.toISOString(),
          listenedSec: h.listenedSec,
          listenedPct: h.listenedPct,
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
