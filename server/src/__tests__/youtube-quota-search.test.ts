import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { resetEnvCacheForTests } from '../config/env.js';
import { QuotaLedgerModel } from '../models/QuotaLedger.js';
import { TrackModel } from '../models/Track.js';
import { getUnitsUsedToday } from '../services/quota-manager.js';
import { YouTubeService } from '../services/youtube-service.js';

let mongod: MongoMemoryServer;

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.JWT_ACCESS_SECRET = 'test_access_secret_12345';
  process.env.JWT_REFRESH_SECRET = 'test_refresh_secret_12345';
  process.env.YOUTUBE_API_KEY = 'fake_yt_key_for_tests';
  process.env.YT_DAILY_QUOTA_BUDGET = '9000';
  process.env.ADMIN_TOKEN = 'test_admin_token';
  resetEnvCacheForTests();

  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

beforeEach(async () => {
  const collections = mongoose.connection.collections;
  for (const key of Object.keys(collections)) {
    await collections[key].deleteMany({});
  }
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

describe('Quota Manager, Search Cache & YouTube Service', () => {
  it('filters non-embeddable and invalid-duration videos, caches search, and deduplicates in-flight calls', async () => {
    const mockFetch = createMockYtFetch();
    const ytService = new YouTubeService(mockFetch);

    // Concurrent identical requests should share 1 upstream search + 1 videos call = 2 fetch calls
    const [r1, r2] = await Promise.all([
      ytService.fetchAndUpsertFromYouTube('Apna Bana Le'),
      ytService.fetchAndUpsertFromYouTube('  apna   bana le  '),
    ]);

    expect(r1.tracks).toHaveLength(1);
    expect(r1.tracks[0].id).toBe('vid-good-1');
    expect(r2.tracks).toHaveLength(1);
    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(await getUnitsUsedToday()).toBe(101);

    // Second sequential search hits SearchCache with 0 new quota units
    const r3 = await ytService.search('Apna Bana Le');
    expect(r3.tracks).toHaveLength(1);
    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(await getUnitsUsedToday()).toBe(101);
  });

  it('refuses upstream calls when daily quota budget is reached and returns degraded=true', async () => {
    const today = new Date().toISOString().slice(0, 10);
    await QuotaLedgerModel.create({ date: today, unitsUsed: 8950, calls: [] });

    const mockFetch = createMockYtFetch();
    const ytService = new YouTubeService(mockFetch);

    const res = await ytService.fetchAndUpsertFromYouTube('new query');
    expect(res.degraded).toBe(true);
    expect(res.tracks).toEqual([]);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('marks tracks unplayable via POST /api/tracks/:id/unplayable and protects /api/admin/quota', async () => {
    await TrackModel.create({
      _id: 'vid-err',
      title: 'Broken Video',
      cleanTitle: 'Broken Video',
      artist: 'Artist',
      channelId: 'ch-1',
      channelTitle: 'Channel',
      durationSec: 200,
      embeddable: true,
      playable: true,
    });

    const app = createApp(new YouTubeService(createMockYtFetch()));
    const markRes = await request(app).post('/api/tracks/vid-err/unplayable');
    expect(markRes.status).toBe(200);

    const doc = await TrackModel.findById('vid-err').lean();
    expect(doc?.playable).toBe(false);

    const unauthQuota = await request(app).get('/api/admin/quota');
    expect(unauthQuota.status).toBe(401);

    const authQuota = await request(app)
      .get('/api/admin/quota')
      .set('x-admin-token', 'test_admin_token');
    expect(authQuota.status).toBe(200);
    expect(authQuota.body.data.budget).toBe(9000);
  });
});
