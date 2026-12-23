import bcrypt from 'bcryptjs';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import {
  generateRefreshToken,
  getRefreshCookieOptions,
  hashRefreshToken,
  REFRESH_COOKIE_NAME,
  REFRESH_TOKEN_TTL_DAYS,
  requireAuth,
  signAccessToken,
  type AuthenticatedRequest,
} from '../middleware/auth.js';
import { RefreshTokenModel } from '../models/RefreshToken.js';
import { UserModel, type UserDocument } from '../models/User.js';
import { AppError } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';

const BCRYPT_COST = process.env.NODE_ENV === 'test' ? 4 : 12;

const registerSchema = z.object({
  email: z.string().trim().email('Please provide a valid email address').toLowerCase(),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  displayName: z.string().trim().min(1, 'Display name is required').max(60),
});

const loginSchema = z.object({
  email: z.string().trim().email('Invalid email or password').toLowerCase(),
  password: z.string().min(1, 'Invalid email or password').max(128),
});

export function serializeUser(user: UserDocument) {
  return {
    id: user._id.toString(),
    email: user.email,
    displayName: user.displayName,
    settings: user.settings,
    onboardingDone: user.onboardingDone,
    createdAt: user.createdAt.toISOString(),
  };
}

async function issueSession(
  user: UserDocument,
  userAgent: string
): Promise<{ accessToken: string; refreshToken: string }> {
  const accessToken = signAccessToken({
    sub: user._id.toString(),
    email: user.email,
  });
  const refreshToken = generateRefreshToken();
  const expiresAt = new Date(
    Date.now() + REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000
  );

  await RefreshTokenModel.create({
    userId: user._id,
    tokenHash: hashRefreshToken(refreshToken),
    expiresAt,
    userAgent: userAgent.slice(0, 200),
  });

  return { accessToken, refreshToken };
}

export function createAuthRouter(): Router {
  const router = Router();

  const loginLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 5,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => process.env.NODE_ENV === 'test',
    keyGenerator: (req) => {
      const email = typeof req.body?.email === 'string' ? req.body.email.toLowerCase() : '';
      return `${req.ip}:${email}`;
    },
    handler: (_req, res) => {
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many login attempts. Please wait a minute and try again.',
        },
      });
    },
  });

  router.post('/register', async (req, res, next) => {
    try {
      const parsed = registerSchema.parse(req.body);
      const existing = await UserModel.findOne({ email: parsed.email }).lean();
      if (existing) {
        throw new AppError(409, 'EMAIL_IN_USE', 'An account with this email already exists');
      }

      const passwordHash = await bcrypt.hash(parsed.password, BCRYPT_COST);
      const user = await UserModel.create({
        email: parsed.email,
        passwordHash,
        displayName: parsed.displayName,
      });

      const { accessToken, refreshToken } = await issueSession(
        user,
        req.get('user-agent') ?? 'unknown'
      );

      res.cookie(REFRESH_COOKIE_NAME, refreshToken, getRefreshCookieOptions());
      sendSuccess(res, { user: serializeUser(user), accessToken }, 201);
    } catch (err) {
      next(err);
    }
  });

  router.post('/login', loginLimiter, async (req, res, next) => {
    try {
      const parsed = loginSchema.parse(req.body);
      const user = await UserModel.findOne({ email: parsed.email });
      if (!user) {
        throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
      }

      const valid = await bcrypt.compare(parsed.password, user.passwordHash);
      if (!valid) {
        throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
      }

      const { accessToken, refreshToken } = await issueSession(
        user,
        req.get('user-agent') ?? 'unknown'
      );

      res.cookie(REFRESH_COOKIE_NAME, refreshToken, getRefreshCookieOptions());
      sendSuccess(res, { user: serializeUser(user), accessToken });
    } catch (err) {
      next(err);
    }
  });

  router.post('/refresh', async (req, res, next) => {
    try {
      const rawToken = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
      if (!rawToken) {
        throw new AppError(401, 'REFRESH_MISSING', 'Refresh token missing');
      }

      const tokenHash = hashRefreshToken(rawToken);
      const stored = await RefreshTokenModel.findOneAndDelete({ tokenHash });
      if (!stored || stored.expiresAt.getTime() < Date.now()) {
        res.clearCookie(REFRESH_COOKIE_NAME);
        throw new AppError(401, 'REFRESH_INVALID', 'Session expired. Please sign in again.');
      }

      const user = await UserModel.findById(stored.userId);
      if (!user) {
        res.clearCookie(REFRESH_COOKIE_NAME);
        throw new AppError(401, 'USER_NOT_FOUND', 'Account no longer exists');
      }

      const { accessToken, refreshToken } = await issueSession(
        user,
        req.get('user-agent') ?? 'unknown'
      );

      res.cookie(REFRESH_COOKIE_NAME, refreshToken, getRefreshCookieOptions());
      sendSuccess(res, { user: serializeUser(user), accessToken });
    } catch (err) {
      next(err);
    }
  });

  router.post('/logout', async (req, res, next) => {
    try {
      const rawToken = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
      if (rawToken) {
        await RefreshTokenModel.deleteOne({ tokenHash: hashRefreshToken(rawToken) });
      }
      res.clearCookie(REFRESH_COOKIE_NAME);
      sendSuccess(res, { ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.post('/logout-all', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      await RefreshTokenModel.deleteMany({ userId: req.userId });
      res.clearCookie(REFRESH_COOKIE_NAME);
      sendSuccess(res, { ok: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
