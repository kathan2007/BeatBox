import mongoose from 'mongoose';
import { createApp } from './app.js';
import { getEnv } from './config/env.js';
import { logger } from './config/logger.js';
import { TrackModel } from './models/Track.js';

async function ensureTrackIndexes() {
  try {
    const indexes = await TrackModel.collection.indexes();
    for (const idx of indexes) {
      if (idx.name && idx.textIndexVersion && idx.language_override !== 'textLangOverride') {
        await TrackModel.collection.dropIndex(idx.name);
        logger.info({ index: idx.name }, 'Dropped stale Track text index');
      }
    }
    await TrackModel.syncIndexes();
  } catch (err) {
    logger.warn({ err }, 'Could not sync Track indexes');
  }
}

async function main() {
  const env = getEnv();

  try {
    await mongoose.connect(env.MONGODB_URI);
    logger.info('Connected to MongoDB');
    await ensureTrackIndexes();
  } catch (err) {
    logger.warn(
      { err },
      'Could not connect to MongoDB on startup; guest music routes remain available'
    );
  }

  const app = createApp();
  const server = app.listen(env.PORT, () => {
    logger.info(`BeatBox server listening on http://localhost:${env.PORT}`);
  });

  const shutdown = async () => {
    logger.info('Shutting down server...');
    server.close();
    await mongoose.disconnect();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  logger.error({ err }, 'Fatal startup error');
  process.exit(1);
});
