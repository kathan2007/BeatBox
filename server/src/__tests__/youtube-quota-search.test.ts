import request from 'supertest';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { resetEnvCacheForTests } from '../config/env.js';
import { query } from '../db/index.js';
import { getUnitsUsedToday } from '../services/quota-manager.js';
import { YouTubeService } from '../services/youtube-service.js';
import { clearTestTables, setupTestPg } from './pg-test-helper.js';

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = 'postgresql://test:test@127.0.0.1:5432/beatbox_test';
  process.env.JWT_ACCESS_SECRET = 'test_access_secret_12345';
  process.env.JWT_REFRESH_SECRET = 'test_refresh_secret_12345';
  process.env.YOUTUBE_API_KEY = 'fake_yt_key_for_tests';
  process.env.YT_DAILY_QUOTA_BUDGET = '9000';
  process.env.ADMIN_TOKEN = 'test_admin_token';
  resetEnvCacheForTests();

  await setupTestPg();
});

beforeEach(async () => {
  await clearTestTables();
});

function createMockYtFetch() {
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes('/search')) {
      return {
        ok: true,
        json: async () => ({
          items: [
            { id: { videoId: 'vid-good-1' } },
            { id: { videoId: 'vid-nonembed' } },
            { id: { videoId: 'vid-tooshort' } },
            { id: { videoId: 'vid-toolong' } },
          ],
        }),
      };
    }
    return {
      ok: true,
      json: async () => ({
        items: [
          {
            id: 'vid-good-1',
            snippet: {
              title: 'Apna Bana Le | Arijit Singh',
              channelId: 'ch-1',
              channelTitle: 'Zee Music Company',
              tags: ['romantic', 'arijit singh'],
            },
            contentDetails: { duration: 'PT4M10S' },
            status: { embeddable: true },
            statistics: { viewCount: '5000000' },
          },
          {
            id: 'vid-nonembed',
            snippet: { title: 'Blocked Song', channelId: 'ch-2', channelTitle: 'Label' },
            contentDetails: { duration: 'PT3M20S' },
            status: { embeddable: false },
          },
          {
            id: 'vid-tooshort',
            snippet: { title: 'Short Teaser', channelId: 'ch-2', channelTitle: 'Label' },
            contentDetails: { duration: 'PT35S' },
            status: { embeddable: true },
          },
          {
            id: 'vid-toolong',
            snippet: { title: '1 Hour Jukebox', channelId: 'ch-2', channelTitle: 'Label' },
            contentDetails: { duration: 'PT45M0S' },
            status: { embeddable: true },
          },
        ],
      }),
    };
  }) as unknown as typeof fetch;
}

describe('Quota Manager, Search Cache & YouTube Service (PostgreSQL)', () => {
  it('filters non-embeddable and invalid-duration videos, caches search, and deduplicates in-flight calls', async () => {
    const mockFetch = createMockYtFetch();
    const ytService = new YouTubeService(mockFetch);

    const [r1, r2] = await Promise.all([
      ytService.fetchAndUpsertFromYouTube('Apna Bana Le'),
      ytService.fetchAndUpsertFromYouTube('  apna   bana le  '),
    ]);

    expect(r1.tracks).toHaveLength(1);
    expect(r1.tracks[0].id).toBe('vid-good-1');
    expect(r2.tracks).toHaveLength(1);
    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(await getUnitsUsedToday()).toBe(101);

    const r3 = await ytService.search('Apna Bana Le');
    expect(r3.tracks).toHaveLength(1);
    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(await getUnitsUsedToday()).toBe(101);
  });

  it('refuses upstream calls when daily quota budget is reached and returns degraded=true', async () => {
    const today = new Date().toISOString().slice(0, 10);
    await query(
      "INSERT INTO quota_ledger (date, units_used, calls) VALUES ($1, 8950, '[]'::jsonb)",
      [today]
    );

    const mockFetch = createMockYtFetch();
    const ytService = new YouTubeService(mockFetch);

    const res = await ytService.fetchAndUpsertFromYouTube('new query');
    expect(res.degraded).toBe(true);
    expect(res.tracks).toEqual([]);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('marks tracks unplayable via POST /api/tracks/:id/unplayable and protects /api/admin/quota', async () => {
    await query(
      `INSERT INTO tracks (id, title, clean_title, artist, channel_id, channel_title, duration_sec, embeddable, playable)
       VALUES ('vid-err', 'Broken Video', 'Broken Video', 'Artist', 'ch-1', 'Channel', 200, true, true)`
    );

    const app = createApp(new YouTubeService(createMockYtFetch()));
    const markRes = await request(app).post('/api/tracks/vid-err/unplayable');
    expect(markRes.status).toBe(200);

    const docRes = await query<{ playable: boolean }>(
      "SELECT playable FROM tracks WHERE id = 'vid-err'"
    );
    expect(docRes.rows[0]?.playable).toBe(false);

    const unauthQuota = await request(app).get('/api/admin/quota');
    expect(unauthQuota.status).toBe(401);

    const authQuota = await request(app)
      .get('/api/admin/quota')
      .set('x-admin-token', 'test_admin_token');
    expect(authQuota.status).toBe(200);
    expect(authQuota.body.data.budget).toBe(9000);
  });
});
