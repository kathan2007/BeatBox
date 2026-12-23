import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { PlaylistModel, type PlaylistDocument } from '../models/Playlist.js';
import { recordTasteAction } from '../services/taste-engine.js';
import { AppError } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';
import { paginationQuerySchema, trackSnapshotInputSchema } from '../utils/schemas.js';

const createPlaylistSchema = z.object({
  name: z.string().trim().min(1, 'Playlist name is required').max(100),
  description: z.string().trim().max(300).optional(),
  isPublic: z.boolean().default(false),
});

const updatePlaylistSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  description: z.string().trim().max(300).optional(),
  isPublic: z.boolean().optional(),
});

const addTrackSchema = z.object({
  trackId: z.string().trim().min(1),
  snapshot: trackSnapshotInputSchema,
});

const reorderSchema = z.object({
  trackIds: z.array(z.string().min(1)).min(1),
});

function serializePlaylist(
  doc: Pick<
    PlaylistDocument,
    '_id' | 'userId' | 'name' | 'description' | 'isPublic' | 'tracks' | 'createdAt' | 'updatedAt'
  >
) {
  return {
    id: doc._id.toString(),
    userId: doc.userId.toString(),
    name: doc.name,
    description: doc.description,
    isPublic: doc.isPublic,
    tracks: doc.tracks.map((t) => ({
      trackId: t.trackId,
      addedAt: t.addedAt instanceof Date ? t.addedAt.toISOString() : String(t.addedAt),
      snapshot: t.snapshot,
    })),
    createdAt: doc.createdAt instanceof Date ? doc.createdAt.toISOString() : String(doc.createdAt),
    updatedAt: doc.updatedAt instanceof Date ? doc.updatedAt.toISOString() : String(doc.updatedAt),
  };
}

function assertValidObjectId(id: string | string[]): string {
  const value = Array.isArray(id) ? id[0] : id;
  if (!value || !mongoose.Types.ObjectId.isValid(value)) {
    throw new AppError(404, 'PLAYLIST_NOT_FOUND', 'Playlist not found');
  }
  return value;
}

export function createPlaylistsRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/', async (req: AuthenticatedRequest, res, next) => {
    try {
      const { limit, offset } = paginationQuerySchema.parse(req.query);
      const [docs, total] = await Promise.all([
        PlaylistModel.find({ userId: req.userId })
          .sort({ updatedAt: -1 })
          .skip(offset)
          .limit(limit)
          .lean(),
        PlaylistModel.countDocuments({ userId: req.userId }),
      ]);
      sendSuccess(res, {
        playlists: docs.map((d) => serializePlaylist(d)),
        total,
        limit,
        offset,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = createPlaylistSchema.parse(req.body);
      const doc = await PlaylistModel.create({
        userId: req.userId,
        name: parsed.name,
        description: parsed.description,
        isPublic: parsed.isPublic,
        tracks: [],
      });
      sendSuccess(res, { playlist: serializePlaylist(doc) }, 201);
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', async (req: AuthenticatedRequest, res, next) => {
    try {
      const id = assertValidObjectId(req.params.id);
      const doc = await PlaylistModel.findById(id).lean();
      if (!doc) {
        throw new AppError(404, 'PLAYLIST_NOT_FOUND', 'Playlist not found');
      }
      if (doc.userId.toString() !== req.userId) {
        throw new AppError(403, 'FORBIDDEN', 'You do not have access to this playlist');
      }
      sendSuccess(res, { playlist: serializePlaylist(doc) });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', async (req: AuthenticatedRequest, res, next) => {
    try {
      const id = assertValidObjectId(req.params.id);
      const parsed = updatePlaylistSchema.parse(req.body);
      const existing = await PlaylistModel.findById(id);
      if (!existing) {
        throw new AppError(404, 'PLAYLIST_NOT_FOUND', 'Playlist not found');
      }
      if (existing.userId.toString() !== req.userId) {
        throw new AppError(403, 'FORBIDDEN', 'You do not have access to this playlist');
      }

      if (parsed.name !== undefined) existing.name = parsed.name;
      if (parsed.description !== undefined) existing.description = parsed.description;
      if (parsed.isPublic !== undefined) existing.isPublic = parsed.isPublic;
      await existing.save();

      sendSuccess(res, { playlist: serializePlaylist(existing) });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id', async (req: AuthenticatedRequest, res, next) => {
    try {
      const id = assertValidObjectId(req.params.id);
      const existing = await PlaylistModel.findById(id);
      if (!existing) {
        throw new AppError(404, 'PLAYLIST_NOT_FOUND', 'Playlist not found');
      }
      if (existing.userId.toString() !== req.userId) {
        throw new AppError(403, 'FORBIDDEN', 'You do not have access to this playlist');
      }
      await existing.deleteOne();
      sendSuccess(res, { deleted: true });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/tracks', async (req: AuthenticatedRequest, res, next) => {
    try {
      const id = assertValidObjectId(req.params.id);
      const parsed = addTrackSchema.parse(req.body);
      const existing = await PlaylistModel.findById(id);
      if (!existing) {
        throw new AppError(404, 'PLAYLIST_NOT_FOUND', 'Playlist not found');
      }
      if (existing.userId.toString() !== req.userId) {
        throw new AppError(403, 'FORBIDDEN', 'You do not have access to this playlist');
      }

      const alreadyInPlaylist = existing.tracks.some((t) => t.trackId === parsed.trackId);
      if (!alreadyInPlaylist) {
        existing.tracks.push({
          trackId: parsed.trackId,
          addedAt: new Date(),
          snapshot: parsed.snapshot,
        });
        await existing.save();
        await recordTasteAction(req.userId!, {
          type: 'addToPlaylist',
          snapshot: parsed.snapshot,
        });
      }

      sendSuccess(res, { playlist: serializePlaylist(existing) });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id/tracks/:trackId', async (req: AuthenticatedRequest, res, next) => {
    try {
      const id = assertValidObjectId(req.params.id);
      const existing = await PlaylistModel.findById(id);
      if (!existing) {
        throw new AppError(404, 'PLAYLIST_NOT_FOUND', 'Playlist not found');
      }
      if (existing.userId.toString() !== req.userId) {
        throw new AppError(403, 'FORBIDDEN', 'You do not have access to this playlist');
      }

      existing.tracks = existing.tracks.filter((t) => t.trackId !== req.params.trackId);
      await existing.save();
      sendSuccess(res, { playlist: serializePlaylist(existing) });
    } catch (err) {
      next(err);
    }
  });

  router.put('/:id/order', async (req: AuthenticatedRequest, res, next) => {
    try {
      const id = assertValidObjectId(req.params.id);
      const parsed = reorderSchema.parse(req.body);
      const existing = await PlaylistModel.findById(id);
      if (!existing) {
        throw new AppError(404, 'PLAYLIST_NOT_FOUND', 'Playlist not found');
      }
      if (existing.userId.toString() !== req.userId) {
        throw new AppError(403, 'FORBIDDEN', 'You do not have access to this playlist');
      }

      const byId = new Map(existing.tracks.map((t) => [t.trackId, t]));
      const reordered = [];
      for (const tid of parsed.trackIds) {
        const item = byId.get(tid);
        if (item) {
          reordered.push(item);
          byId.delete(tid);
        }
      }
      for (const leftover of byId.values()) {
        reordered.push(leftover);
      }

      existing.tracks = reordered;
      await existing.save();
      sendSuccess(res, { playlist: serializePlaylist(existing) });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

export function createPublicPlaylistsRouter(): Router {
  const router = Router();

  router.get('/:id', async (req, res, next) => {
    try {
      const id = assertValidObjectId(req.params.id);
      const doc = await PlaylistModel.findOne({
        _id: id,
        isPublic: true,
      }).lean();
      if (!doc) {
        throw new AppError(404, 'PLAYLIST_NOT_FOUND', 'Public playlist not found');
      }
      sendSuccess(res, { playlist: serializePlaylist(doc) });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
