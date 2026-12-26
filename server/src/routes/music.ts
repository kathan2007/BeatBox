import type { MoodTag } from '@beatbox/shared';
import { Router } from 'express';
import { z } from 'zod';
import { getEnv } from '../config/env.js';
import { query } from '../db/index.js';
import { optionalAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { getQuotaStatus } from '../services/quota-manager.js';
import {
  getHomeRecommendations,
  getNextQueueTracks,
} from '../services/recommendation-service.js';
import {
  defaultYouTubeService,
  serializeTrack,
  type TrackRow,
  YouTubeService,
} from '../services/youtube-service.js';
import { AppError } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';

const searchQuerySchema = z.object({
  q: z.string().trim().min(1, 'Search query q is required').max(120),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().trim().optional(),
});

const browseParamsSchema = z.object({
  mood: z.enum(['romantic', 'workout', 'sad', 'party', 'chill']),
});

const browseQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  lang: z.enum(['hi', 'en', 'pa', 'gu', 'other']).optional(),
});

const nextQuerySchema = z.object({
  currentId: z.string().trim().optional(),
  mood: z
    .enum(['romantic', 'workout', 'sad', 'party', 'chill', 'devotional', 'motivational'])
    .optional(),
  exclude: z.string().trim().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

export function createMusicRouter(ytService: YouTubeService = defaultYouTubeService): Router {
  const router = Router();

  router.get('/search', async (req, res, next) => {
    try {
      const parsed = searchQuerySchema.parse(req.query);
      const result = await ytService.search(parsed.q, parsed.limit, parsed.cursor);
      sendSuccess(res, result);
    } catch (err) {
      next(err);
    }
  });

  router.get('/browse/:mood', async (req, res, next) => {
    try {
      const { mood } = browseParamsSchema.parse(req.params);
      const { limit, lang } = browseQuerySchema.parse(req.query);
      const moodPattern = `%"${mood}"%`;

      const fetchBrowseRows = async () => {
        if (lang) {
          return query<TrackRow>(
            `SELECT * FROM tracks
             WHERE playable = true AND embeddable = true
               AND mood_tags::text ILIKE $1
               AND language = $2
             ORDER BY view_count DESC
             LIMIT $3`,
            [moodPattern, lang, limit]
          );
        }
        return query<TrackRow>(
          `SELECT * FROM tracks
           WHERE playable = true AND embeddable = true
             AND mood_tags::text ILIKE $1
           ORDER BY view_count DESC
           LIMIT $2`,
          [moodPattern, limit]
        );
      };

      let docsRes = await fetchBrowseRows();
      let degraded = false;

      if (docsRes.rows.length < 8) {
        const ytRes = await ytService.fetchAndUpsertFromYouTube(
          `${mood} ${lang === 'en' ? 'english' : 'hindi'} songs`,
          { moodHint: mood as MoodTag, languageHint: lang ?? 'hi', maxResults: 20 }
        );
        degraded = ytRes.degraded;
        docsRes = await fetchBrowseRows();
      }

      sendSuccess(res, {
        tracks: docsRes.rows.map(serializeTrack),
        degraded,
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/artist/:name', async (req, res, next) => {
    try {
      const name = decodeURIComponent(req.params.name).trim();
      if (!name) {
        throw new AppError(400, 'INVALID_ARTIST', 'Artist name is required');
      }
      const docsRes = await query<TrackRow>(
        `SELECT * FROM tracks
         WHERE playable = true AND embeddable = true
           AND artist ILIKE $1
         ORDER BY view_count DESC
         LIMIT 30`,
        [`%${name}%`]
      );

      sendSuccess(res, {
        artist: name,
        tracks: docsRes.rows.map(serializeTrack),
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/tracks/:id', async (req, res, next) => {
    try {
      const docRes = await query<TrackRow>('SELECT * FROM tracks WHERE id = $1', [
        req.params.id,
      ]);
      const row = docRes.rows[0];
      if (!row) {
        throw new AppError(404, 'TRACK_NOT_FOUND', 'Track not found');
      }
      sendSuccess(res, { track: serializeTrack(row) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/tracks/:id/unplayable', async (req, res, next) => {
    try {
      await query('UPDATE tracks SET playable = false WHERE id = $1', [req.params.id]);
      sendSuccess(res, { markedUnplayable: true });
    } catch (err) {
      next(err);
    }
  });

  router.get('/next', optionalAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = nextQuerySchema.parse(req.query);
      const excludeIds = parsed.exclude
        ? parsed.exclude
            .split(',')
            .map((id) => id.trim())
            .filter(Boolean)
        : [];
      const result = await getNextQueueTracks(ytService, {
        currentId: parsed.currentId,
        mood: parsed.mood,
        excludeIds,
        limit: parsed.limit,
        userId: req.userId,
      });
      sendSuccess(res, result);
    } catch (err) {
      next(err);
    }
  });

  router.get(
    '/recommendations/home',
    optionalAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const result = await getHomeRecommendations(req.userId);
        sendSuccess(res, result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/admin/quota', async (req, res, next) => {
    try {
      const token =
        (req.headers['x-admin-token'] as string | undefined) ||
        (typeof req.query.token === 'string' ? req.query.token : undefined);
      if (!token || token !== getEnv().ADMIN_TOKEN) {
        throw new AppError(401, 'UNAUTHORIZED', 'Valid admin token required');
      }
      const status = await getQuotaStatus();
      sendSuccess(res, status);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
