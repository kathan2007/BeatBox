import type { MoodTag, TrackLanguage } from '@beatbox/shared';
import { getEnv } from '../config/env.js';
import { logger } from '../config/logger.js';
import { ensureSchema, getPool, query } from '../db/index.js';
import { getUnitsUsedToday } from '../services/quota-manager.js';
import {
  defaultYouTubeService,
  normalizeQueryKey,
} from '../services/youtube-service.js';

interface SeedQuery {
  q: string;
  mood: MoodTag;
  lang: TrackLanguage;
}

const SEED_BUDGET_CAP = 4000;

const CURATED_QUERIES: SeedQuery[] = [
  { q: 'arijit singh romantic songs', mood: 'romantic', lang: 'hi' },
  { q: 'bollywood romantic hits', mood: 'romantic', lang: 'hi' },
  { q: 'apna bana le arijit singh', mood: 'romantic', lang: 'hi' },
  { q: 'kesariya brahmastra song', mood: 'romantic', lang: 'hi' },
  { q: 'atif aslam romantic songs', mood: 'romantic', lang: 'hi' },
  { q: 'shreya ghoshal romantic hits', mood: 'romantic', lang: 'hi' },
  { q: 'jubin nautiyal love songs', mood: 'romantic', lang: 'hi' },
  { q: 'punjabi romantic songs diljit', mood: 'romantic', lang: 'pa' },
  { q: 'english romantic love songs', mood: 'romantic', lang: 'en' },
  { q: 'tum hi ho aashiqui 2', mood: 'romantic', lang: 'hi' },
  { q: 'bollywood workout gym songs', mood: 'workout', lang: 'hi' },
  { q: 'sultan dangal workout bollywood songs', mood: 'workout', lang: 'hi' },
  { q: 'shoorveer rapriya balam motivation', mood: 'workout', lang: 'hi' },
  { q: 'kar har maidaan fateh song', mood: 'workout', lang: 'hi' },
  { q: 'zinda bhaag milkha bhaag', mood: 'workout', lang: 'hi' },
  { q: 'punjabi gym workout songs', mood: 'workout', lang: 'pa' },
  { q: 'sidhu moose wala gym songs', mood: 'workout', lang: 'pa' },
  { q: 'hindi motivational workout songs', mood: 'workout', lang: 'hi' },
  { q: 'english workout gym music', mood: 'workout', lang: 'en' },
  { q: 'high energy phonk workout', mood: 'workout', lang: 'en' },
  { q: 'arijit singh sad songs', mood: 'sad', lang: 'hi' },
  { q: 'bollywood heartbreak sad songs', mood: 'sad', lang: 'hi' },
  { q: 'channa mereya ae dil hai mushkil', mood: 'sad', lang: 'hi' },
  { q: 'agar tum saath ho tamasha', mood: 'sad', lang: 'hi' },
  { q: 'b praak sad songs', mood: 'sad', lang: 'pa' },
  { q: 'darshan raval sad songs', mood: 'sad', lang: 'hi' },
  { q: 'english sad heartbreak songs', mood: 'sad', lang: 'en' },
  { q: 'bollywood party dance songs', mood: 'party', lang: 'hi' },
  { q: 'badshah party hits', mood: 'party', lang: 'hi' },
  { q: 'yo yo honey singh party songs', mood: 'party', lang: 'hi' },
  { q: 'punjabi party bhangra hits', mood: 'party', lang: 'pa' },
  { q: 'diljit dosanjh party songs', mood: 'party', lang: 'pa' },
  { q: 'bollywood dj remix mashup', mood: 'party', lang: 'hi' },
  { q: 'english dance party hits', mood: 'party', lang: 'en' },
  { q: 'hindi lofi slowed reverb songs', mood: 'chill', lang: 'hi' },
  { q: 'bollywood lofi chill mix', mood: 'chill', lang: 'hi' },
  { q: 'pritam chill acoustic songs', mood: 'chill', lang: 'hi' },
  { q: 'ar rahman chill sufi songs', mood: 'chill', lang: 'hi' },
  { q: 'ap dhillon chill songs', mood: 'chill', lang: 'pa' },
  { q: 'english lofi chill beats', mood: 'chill', lang: 'en' },
];

async function runSeed() {
  const env = getEnv();
  await ensureSchema();
  logger.info('Connected to PostgreSQL for catalog seeding');

  const startUnits = await getUnitsUsedToday();
  let totalTracks = 0;

  for (const item of CURATED_QUERIES) {
    const key = normalizeQueryKey(item.q);
    const cached = await query<{ video_ids: string[] }>(
      'SELECT video_ids FROM search_cache WHERE query_key = $1',
      [key]
    );
    if (cached.rows[0] && cached.rows[0].video_ids.length > 0) {
      logger.info({ q: item.q }, 'Already cached, skipping');
      continue;
    }

    const currentUnits = await getUnitsUsedToday();
    if (currentUnits - startUnits >= SEED_BUDGET_CAP) {
      logger.warn(
        { spent: currentUnits - startUnits, cap: SEED_BUDGET_CAP },
        'Seed budget cap reached, stopping cleanly'
      );
      break;
    }

    const res = await defaultYouTubeService.fetchAndUpsertFromYouTube(item.q, {
      moodHint: item.mood,
      languageHint: item.lang,
      maxResults: 20,
      budgetOverride: Math.min(env.YT_DAILY_QUOTA_BUDGET, startUnits + SEED_BUDGET_CAP),
    });

    totalTracks += res.tracks.length;
    logger.info(
      { q: item.q, fetched: res.tracks.length, degraded: res.degraded },
      'Seeded query'
    );
    if (res.degraded) break;
  }

  const endUnits = await getUnitsUsedToday();
  logger.info(
    { totalTracksAddedOrUpdated: totalTracks, unitsSpentThisRun: endUnits - startUnits },
    'Catalog seed complete'
  );
  await getPool().end?.();
}

runSeed().catch((err) => {
  logger.error({ err }, 'Seed catalog failed');
  process.exit(1);
});
