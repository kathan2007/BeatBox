import { createApp } from './app.js';
import { getEnv } from './config/env.js';
import { logger } from './config/logger.js';
import { ensureSchema, getPool, setDbConnected } from './db/index.js';

async function main() {
  const env = getEnv();

  try {
    await ensureSchema();
    logger.info('Connected to PostgreSQL and verified schema');
  } catch (err) {
    setDbConnected(false);
    logger.warn(
      { err },
      'Could not connect to PostgreSQL on startup; check DATABASE_URL'
    );
  }

  const app = createApp();
  const server = app.listen(env.PORT, () => {
    logger.info(`BeatBox server listening on http://localhost:${env.PORT}`);
  });

  const shutdown = async () => {
    logger.info('Shutting down server...');
    server.close();
    await getPool().end?.();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  logger.error({ err }, 'Fatal startup error');
  process.exit(1);
});
