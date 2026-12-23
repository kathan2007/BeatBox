import { Router } from 'express';
import { z } from 'zod';
import {
  REFRESH_COOKIE_NAME,
  requireAuth,
  type AuthenticatedRequest,
} from '../middleware/auth.js';
import { HistoryModel } from '../models/History.js';
import { LikeModel } from '../models/Like.js';
import { PlaylistModel } from '../models/Playlist.js';
import { RefreshTokenModel } from '../models/RefreshToken.js';
import { TasteProfileModel } from '../models/TasteProfile.js';
import { UserModel } from '../models/User.js';
import {
  getDecayedTasteProfile,
  resetTasteProfile,
  seedTasteFromOnboarding,
} from '../services/taste-engine.js';
import { AppError } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';
import { serializeUser } from './auth.js';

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
      const user = await UserModel.findById(req.userId);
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
      const update: Record<string, unknown> = {};
      if (parsed.displayName !== undefined) update.displayName = parsed.displayName;

      const user = await UserModel.findByIdAndUpdate(
        req.userId,
        { $set: update },
        { new: true }
      );
      if (!user) {
        throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
      }
      sendSuccess(res, { user: serializeUser(user) });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/settings', async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = updateSettingsSchema.parse(req.body);
      const update: Record<string, unknown> = {};
      if (parsed.autoContinue !== undefined) {
        update['settings.autoContinue'] = parsed.autoContinue;
      }
      if (parsed.theme !== undefined) {
        update['settings.theme'] = parsed.theme;
      }
      if (parsed.preferredLanguages !== undefined) {
        update['settings.preferredLanguages'] = parsed.preferredLanguages;
      }
      if (parsed.showWhyThisSong !== undefined) {
        update['settings.showWhyThisSong'] = parsed.showWhyThisSong;
      }

      const user = await UserModel.findByIdAndUpdate(
        req.userId,
        { $set: update },
        { new: true }
      );
      if (!user) {
        throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
      }
      sendSuccess(res, { user: serializeUser(user) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/onboarding', async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = onboardingSchema.parse(req.body);
      await seedTasteFromOnboarding(req.userId!, parsed);
      const user = await UserModel.findByIdAndUpdate(
        req.userId,
        {
          $set: {
            onboardingDone: true,
            'settings.preferredLanguages': parsed.languages,
          },
        },
        { new: true }
      );
      if (!user) {
        throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
      }
      sendSuccess(res, { user: serializeUser(user) });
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
      await UserModel.findByIdAndUpdate(req.userId, {
        $set: { onboardingDone: false },
      });
      sendSuccess(res, { ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/', async (req: AuthenticatedRequest, res, next) => {
    try {
      const userId = req.userId!;
      await Promise.all([
        PlaylistModel.deleteMany({ userId }),
        LikeModel.deleteMany({ userId }),
        HistoryModel.deleteMany({ userId }),
        RefreshTokenModel.deleteMany({ userId }),
        TasteProfileModel.deleteMany({ userId }),
        UserModel.deleteOne({ _id: userId }),
      ]);
      res.clearCookie(REFRESH_COOKIE_NAME);
      sendSuccess(res, { deleted: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
