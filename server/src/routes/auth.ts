import crypto from 'node:crypto';
import type { UserSettings } from '@beatbox/shared';
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { query } from '../db/index.js';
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

export interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  display_name: string;
  settings: UserSettings;
  onboarding_done: boolean;
  created_at: Date;
  updated_at: Date;
}

export function serializeUser(user: UserRow) {
  return {
    id: user.id,
    email: user.email,
    displayName: user.display_name,
    settings: user.settings,
    onboardingDone: user.onboarding_done,
    createdAt: new Date(user.created_at).toISOString(),
  };
}

async function issueSession(
  user: UserRow,
  userAgent: string
): Promise<{ accessToken: string; refreshToken: string }> {
  const accessToken = signAccessToken({
    sub: user.id,
    email: user.email,
  });
  const refreshToken = generateRefreshToken();
  const expiresAt = new Date(
    Date.now() + REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000
  );

  await query(
    `INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at, user_agent)
     VALUES ($1, $2, $3, $4, $5)`,
    [
      crypto.randomUUID(),
      user.id,
      hashRefreshToken(refreshToken),
      expiresAt,
      userAgent.slice(0, 200),
    ]
  );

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
      const existing = await query<{ id: string }>(
        'SELECT id FROM users WHERE email = $1',
        [parsed.email]
      );
      if (existing.rows.length > 0) {
        throw new AppError(409, 'EMAIL_IN_USE', 'An account with this email already exists');
      }

      const passwordHash = await bcrypt.hash(parsed.password, BCRYPT_COST);
      const userId = crypto.randomUUID();
      const inserted = await query<UserRow>(
        `INSERT INTO users (id, email, password_hash, display_name)
         VALUES ($1, $2, $3, $4)
         RETURNING *`,
        [userId, parsed.email, passwordHash, parsed.displayName]
      );
      const user = inserted.rows[0];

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
      const found = await query<UserRow>('SELECT * FROM users WHERE email = $1', [
        parsed.email,
      ]);
      const user = found.rows[0];
      if (!user) {
        throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
      }

      const valid = await bcrypt.compare(parsed.password, user.password_hash);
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
      const deleted = await query<{ user_id: string; expires_at: Date }>(
        'DELETE FROM refresh_tokens WHERE token_hash = $1 RETURNING user_id, expires_at',
        [tokenHash]
      );
      const stored = deleted.rows[0];
      if (!stored || new Date(stored.expires_at).getTime() < Date.now()) {
        res.clearCookie(REFRESH_COOKIE_NAME);
        throw new AppError(401, 'REFRESH_INVALID', 'Session expired. Please sign in again.');
      }

      const userRes = await query<UserRow>('SELECT * FROM users WHERE id = $1', [
        stored.user_id,
      ]);
      const user = userRes.rows[0];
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
        await query('DELETE FROM refresh_tokens WHERE token_hash = $1', [
          hashRefreshToken(rawToken),
        ]);
      }
      res.clearCookie(REFRESH_COOKIE_NAME);
      sendSuccess(res, { ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.post('/logout-all', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      await query('DELETE FROM refresh_tokens WHERE user_id = $1', [req.userId]);
      res.clearCookie(REFRESH_COOKIE_NAME);
      sendSuccess(res, { ok: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
