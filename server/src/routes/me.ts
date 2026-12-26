import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db/index.js';
import {
  REFRESH_COOKIE_NAME,
  requireAuth,
  type AuthenticatedRequest,
} from '../middleware/auth.js';
import {
  getDecayedTasteProfile,
  resetTasteProfile,
  seedTasteFromOnboarding,
} from '../services/taste-engine.js';
import { AppError } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';
import { serializeUser, type UserRow } from './auth.js';

const updateMeSchema = z.object({
  displayName: z.string().trim().min(1).max(60).optional(),
});

const updateSettingsSchema = z.object({
  autoContinue: z.boolean().optional(),
  theme: z.enum(['dark', 'auto']).optional(),
  preferredLanguages: z.array(z.enum(['hi', 'en', 'pa', 'gu', 'other'])).max(5).optional(),
  showWhyThisSong: z.boolean().optional(),
});

const onboardingSchema = z.object({
  languages: z.array(z.enum(['hi', 'en', 'pa', 'gu', 'other'])).min(1).max(5),
  moods: z.array(z.string().trim().min(1).max(40)).min(2, 'Pick at least 2 moods').max(10),
  artists: z.array(z.string().trim().min(1).max(80)).max(15).optional(),
});

export function createMeRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/', async (req: AuthenticatedRequest, res, next) => {
    try {
      const found = await query<UserRow>('SELECT * FROM users WHERE id = $1', [req.userId]);
      const user = found.rows[0];
      if (!user) {
        throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
      }
      sendSuccess(res, { user: serializeUser(user) });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/', async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = updateMeSchema.parse(req.body);
      const found = await query<UserRow>('SELECT * FROM users WHERE id = $1', [req.userId]);
      const existing = found.rows[0];
      if (!existing) {
        throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
      }

      const nextName = parsed.displayName ?? existing.display_name;
      const updated = await query<UserRow>(
        'UPDATE users SET display_name = $1, updated_at = NOW() WHERE id = $2 RETURNING *',
        [nextName, req.userId]
      );
      sendSuccess(res, { user: serializeUser(updated.rows[0]) });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/settings', async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = updateSettingsSchema.parse(req.body);
      const found = await query<UserRow>('SELECT * FROM users WHERE id = $1', [req.userId]);
      const existing = found.rows[0];
      if (!existing) {
        throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
      }

      const nextSettings = {
        ...existing.settings,
        ...parsed,
      };
      const updated = await query<UserRow>(
        'UPDATE users SET settings = $1::jsonb, updated_at = NOW() WHERE id = $2 RETURNING *',
        [JSON.stringify(nextSettings), req.userId]
      );
      sendSuccess(res, { user: serializeUser(updated.rows[0]) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/onboarding', async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = onboardingSchema.parse(req.body);
      await seedTasteFromOnboarding(req.userId!, parsed);

      const found = await query<UserRow>('SELECT * FROM users WHERE id = $1', [req.userId]);
      const existing = found.rows[0];
      if (!existing) {
        throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
      }

      const nextSettings = {
        ...existing.settings,
        preferredLanguages: parsed.languages,
      };
      const updated = await query<UserRow>(
        'UPDATE users SET onboarding_done = true, settings = $1::jsonb, updated_at = NOW() WHERE id = $2 RETURNING *',
        [JSON.stringify(nextSettings), req.userId]
      );
      sendSuccess(res, { user: serializeUser(updated.rows[0]) });
    } catch (err) {
      next(err);
    }
  });

  router.get('/taste', async (req: AuthenticatedRequest, res, next) => {
    try {
      const profile = await getDecayedTasteProfile(req.userId!);
      sendSuccess(res, {
        profile: profile
          ? {
              artists: profile.artists,
              tags: profile.tags,
              languages: profile.languages,
              updatedAt: profile.updatedAt.toISOString(),
            }
          : null,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/taste/reset', async (req: AuthenticatedRequest, res, next) => {
    try {
      await resetTasteProfile(req.userId!);
      await query('UPDATE users SET onboarding_done = false, updated_at = NOW() WHERE id = $1', [
        req.userId,
      ]);
      sendSuccess(res, { ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/', async (req: AuthenticatedRequest, res, next) => {
    try {
      await query('DELETE FROM users WHERE id = $1', [req.userId]);
      res.clearCookie(REFRESH_COOKIE_NAME);
      sendSuccess(res, { deleted: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
