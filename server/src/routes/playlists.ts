import crypto from 'node:crypto';
import type { PlaylistTrackItem } from '@beatbox/shared';
import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db/index.js';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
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

interface PlaylistRow {
  id: string;
  user_id: string;
  name: string;
  description: string | null;
  is_public: boolean;
  tracks: PlaylistTrackItem[];
  created_at: Date;
  updated_at: Date;
}

function serializePlaylist(row: PlaylistRow) {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    description: row.description ?? undefined,
    isPublic: row.is_public,
    tracks: (row.tracks ?? []).map((t) => ({
      trackId: t.trackId,
      addedAt: t.addedAt,
      snapshot: t.snapshot,
    })),
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

function paramStr(id: string | string[]): string {
  return Array.isArray(id) ? id[0] : id;
}

export function createPlaylistsRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/', async (req: AuthenticatedRequest, res, next) => {
    try {
      const { limit, offset } = paginationQuerySchema.parse(req.query);
      const [docsRes, countRes] = await Promise.all([
        query<PlaylistRow>(
          'SELECT * FROM playlists WHERE user_id = $1 ORDER BY updated_at DESC LIMIT $2 OFFSET $3',
          [req.userId, limit, offset]
        ),
        query<{ total: string }>(
          'SELECT COUNT(*)::text AS total FROM playlists WHERE user_id = $1',
          [req.userId]
        ),
      ]);
      sendSuccess(res, {
        playlists: docsRes.rows.map(serializePlaylist),
        total: Number(countRes.rows[0]?.total ?? 0),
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
      const id = crypto.randomUUID();
      const inserted = await query<PlaylistRow>(
        `INSERT INTO playlists (id, user_id, name, description, is_public, tracks)
         VALUES ($1, $2, $3, $4, $5, '[]'::jsonb)
         RETURNING *`,
        [id, req.userId, parsed.name, parsed.description ?? null, parsed.isPublic]
      );
      sendSuccess(res, { playlist: serializePlaylist(inserted.rows[0]) }, 201);
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', async (req: AuthenticatedRequest, res, next) => {
    try {
      const id = paramStr(req.params.id);
      const found = await query<PlaylistRow>('SELECT * FROM playlists WHERE id = $1', [id]);
      const row = found.rows[0];
      if (!row) {
        throw new AppError(404, 'PLAYLIST_NOT_FOUND', 'Playlist not found');
      }
      if (row.user_id !== req.userId) {
        throw new AppError(403, 'FORBIDDEN', 'You do not have access to this playlist');
      }
      sendSuccess(res, { playlist: serializePlaylist(row) });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', async (req: AuthenticatedRequest, res, next) => {
    try {
      const id = paramStr(req.params.id);
      const parsed = updatePlaylistSchema.parse(req.body);
      const found = await query<PlaylistRow>('SELECT * FROM playlists WHERE id = $1', [id]);
      const existing = found.rows[0];
      if (!existing) {
        throw new AppError(404, 'PLAYLIST_NOT_FOUND', 'Playlist not found');
      }
      if (existing.user_id !== req.userId) {
        throw new AppError(403, 'FORBIDDEN', 'You do not have access to this playlist');
      }

      const updated = await query<PlaylistRow>(
        `UPDATE playlists
         SET name = $1, description = $2, is_public = $3, updated_at = NOW()
         WHERE id = $4
         RETURNING *`,
        [
          parsed.name ?? existing.name,
          parsed.description !== undefined ? parsed.description : existing.description,
          parsed.isPublic !== undefined ? parsed.isPublic : existing.is_public,
          id,
        ]
      );
      sendSuccess(res, { playlist: serializePlaylist(updated.rows[0]) });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id', async (req: AuthenticatedRequest, res, next) => {
    try {
      const id = paramStr(req.params.id);
      const found = await query<PlaylistRow>('SELECT * FROM playlists WHERE id = $1', [id]);
      const existing = found.rows[0];
      if (!existing) {
        throw new AppError(404, 'PLAYLIST_NOT_FOUND', 'Playlist not found');
      }
      if (existing.user_id !== req.userId) {
        throw new AppError(403, 'FORBIDDEN', 'You do not have access to this playlist');
      }
      await query('DELETE FROM playlists WHERE id = $1', [id]);
      sendSuccess(res, { deleted: true });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/tracks', async (req: AuthenticatedRequest, res, next) => {
    try {
      const id = paramStr(req.params.id);
      const parsed = addTrackSchema.parse(req.body);
      const found = await query<PlaylistRow>('SELECT * FROM playlists WHERE id = $1', [id]);
      const existing = found.rows[0];
      if (!existing) {
        throw new AppError(404, 'PLAYLIST_NOT_FOUND', 'Playlist not found');
      }
      if (existing.user_id !== req.userId) {
        throw new AppError(403, 'FORBIDDEN', 'You do not have access to this playlist');
      }

      const tracks = existing.tracks ?? [];
      if (!tracks.some((t) => t.trackId === parsed.trackId)) {
        const nextTracks: PlaylistTrackItem[] = [
          ...tracks,
          {
            trackId: parsed.trackId,
            addedAt: new Date().toISOString(),
            snapshot: parsed.snapshot,
          },
        ];
        const updated = await query<PlaylistRow>(
          'UPDATE playlists SET tracks = $1::jsonb, updated_at = NOW() WHERE id = $2 RETURNING *',
          [JSON.stringify(nextTracks), id]
        );
        await recordTasteAction(req.userId!, {
          type: 'addToPlaylist',
          snapshot: parsed.snapshot,
        });
        sendSuccess(res, { playlist: serializePlaylist(updated.rows[0]) });
        return;
      }

      sendSuccess(res, { playlist: serializePlaylist(existing) });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id/tracks/:trackId', async (req: AuthenticatedRequest, res, next) => {
    try {
      const id = paramStr(req.params.id);
      const trackId = paramStr(req.params.trackId);
      const found = await query<PlaylistRow>('SELECT * FROM playlists WHERE id = $1', [id]);
      const existing = found.rows[0];
      if (!existing) {
        throw new AppError(404, 'PLAYLIST_NOT_FOUND', 'Playlist not found');
      }
      if (existing.user_id !== req.userId) {
        throw new AppError(403, 'FORBIDDEN', 'You do not have access to this playlist');
      }

      const nextTracks = (existing.tracks ?? []).filter((t) => t.trackId !== trackId);
      const updated = await query<PlaylistRow>(
        'UPDATE playlists SET tracks = $1::jsonb, updated_at = NOW() WHERE id = $2 RETURNING *',
        [JSON.stringify(nextTracks), id]
      );
      sendSuccess(res, { playlist: serializePlaylist(updated.rows[0]) });
    } catch (err) {
      next(err);
    }
  });

  router.put('/:id/order', async (req: AuthenticatedRequest, res, next) => {
    try {
      const id = paramStr(req.params.id);
      const parsed = reorderSchema.parse(req.body);
      const found = await query<PlaylistRow>('SELECT * FROM playlists WHERE id = $1', [id]);
      const existing = found.rows[0];
      if (!existing) {
        throw new AppError(404, 'PLAYLIST_NOT_FOUND', 'Playlist not found');
      }
      if (existing.user_id !== req.userId) {
        throw new AppError(403, 'FORBIDDEN', 'You do not have access to this playlist');
      }

      const byId = new Map((existing.tracks ?? []).map((t) => [t.trackId, t]));
      const reordered: PlaylistTrackItem[] = [];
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

      const updated = await query<PlaylistRow>(
        'UPDATE playlists SET tracks = $1::jsonb, updated_at = NOW() WHERE id = $2 RETURNING *',
        [JSON.stringify(reordered), id]
      );
      sendSuccess(res, { playlist: serializePlaylist(updated.rows[0]) });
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
      const id = paramStr(req.params.id);
      const found = await query<PlaylistRow>(
        'SELECT * FROM playlists WHERE id = $1 AND is_public = true',
        [id]
      );
      const row = found.rows[0];
      if (!row) {
        throw new AppError(404, 'PLAYLIST_NOT_FOUND', 'Public playlist not found');
      }
      sendSuccess(res, { playlist: serializePlaylist(row) });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
