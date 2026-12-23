import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import mongoose from 'mongoose';
import { pinoHttp } from 'pino-http';
import { getEnv } from './config/env.js';
import { logger } from './config/logger.js';
import { createAuthRouter } from './routes/auth.js';
import { createLibraryRouter } from './routes/library.js';
import { createMeRouter } from './routes/me.js';
import { createMusicRouter } from './routes/music.js';
import {
  createPlaylistsRouter,
  createPublicPlaylistsRouter,
} from './routes/playlists.js';
import { defaultYouTubeService, YouTubeService } from './services/youtube-service.js';
import { errorHandler, notFoundHandler } from './utils/errors.js';
import { sendSuccess } from './utils/response.js';

export function createApp(ytService: YouTubeService = defaultYouTubeService) {
  const env = getEnv();
  const app = express();

  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(
    cors({
      origin: env.CLIENT_ORIGIN,
      credentials: true,
    })
  );
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());
  app.use(pinoHttp({ logger }));

  const generalLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 100,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => process.env.NODE_ENV === 'test',
    handler: (_req, res) => {
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many requests. Please slow down and try again.',
        },
      });
    },
  });

  app.use('/api', generalLimiter);

  app.get('/api/health', (_req, res) => {
    const dbReady = mongoose.connection.readyState === 1;
    sendSuccess(res, {
      status: 'ok',
      db: dbReady ? 'connected' : 'disconnected',
      uptime: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api', createMusicRouter(ytService));
  app.use('/api/auth', createAuthRouter());
  app.use('/api/me', createMeRouter());
  app.use('/api/playlists', createPlaylistsRouter());
  app.use('/api/public/playlists', createPublicPlaylistsRouter());
  app.use('/api', createLibraryRouter());

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
