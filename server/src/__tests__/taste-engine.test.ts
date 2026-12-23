import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { resetEnvCacheForTests } from '../config/env.js';
import { CoPlayModel } from '../models/CoPlay.js';
import { TrackModel } from '../models/Track.js';
import { getCoPlayBoostMap, recordCoPlay } from '../services/coplay-service.js';
import { applyVarietyRules, getHomeRecommendations } from '../services/recommendation-service.js';
import {
  applyDecayToScore,
  clampScore,
  computeTasteUpdate,
} from '../services/taste-engine.js';
import { YouTubeService } from '../services/youtube-service.js';

let mongod: MongoMemoryServer;

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.JWT_ACCESS_SECRET = 'test_access_secret_12345';
  process.env.JWT_REFRESH_SECRET = 'test_refresh_secret_12345';
  process.env.YOUTUBE_API_KEY = 'fake_yt_key';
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

async function seedTestTracks() {
  const docs = [];
  for (let i = 1; i <= 10; i++) {
    docs.push({
      _id: `rom-${i}`,
      title: `Romantic Song ${i}`,
      cleanTitle: `Romantic Song ${i}`,
      artist: i <= 5 ? 'Arijit Singh' : `Singer ${i}`,
      channelId: 'ch-rom',
      channelTitle: 'Zee Music',
      thumbnail: '',
      durationSec: 220,
      viewCount: 1000000 - i * 1000,
      moodTags: ['romantic'],
      language: 'hi',
      energy: 'low',
      embeddable: true,
      playable: true,
    });
  }
  for (let i = 1; i <= 6; i++) {
    docs.push({
      _id: `work-${i}`,
      title: `Workout Song ${i}`,
      cleanTitle: `Workout Song ${i}`,
      artist: i <= 3 ? 'Badshah' : `Gym Artist ${i}`,
      channelId: 'ch-work',
      channelTitle: 'T-Series',
      thumbnail: '',
      durationSec: 190,
      viewCount: 900000,
      moodTags: ['workout'],
      language: 'hi',
      energy: 'high',
      embeddable: true,
      playable: true,
    });
  }
  await TrackModel.insertMany(docs);
}

describe('Session-Aware Recommendation Engine & Taste Profile', () => {
  it('applies daily decay (0.98^days), clamps [-20, 100], and scores events accurately', () => {
    expect(clampScore(150)).toBe(100);
    expect(clampScore(-50)).toBe(-20);
    expect(applyDecayToScore(100, 5)).toBeCloseTo(100 * Math.pow(0.98, 5), 1);

    const now = new Date();
    const afterLike = computeTasteUpdate(
      { artists: {}, tags: {}, languages: {}, lastDecayAt: now },
      {
        type: 'like',
        snapshot: {
          title: 'Kesariya',
          artist: 'Arijit Singh',
          thumbnail: '',
          durationSec: 220,
          moodTags: ['romantic'],
          language: 'hi',
        },
      },
      now
    );
    expect(afterLike.artists['arijit singh']).toBe(3);
    expect(afterLike.tags['romantic']).toBe(3);

    const afterSkip = computeTasteUpdate(
      afterLike,
      {
        type: 'skipEarly',
        snapshot: {
          title: 'Badshah Track',
          artist: 'Badshah',
          thumbnail: '',
          durationSec: 190,
          moodTags: ['party'],
        },
        sessionMood: 'workout',
      },
      now
    );
    expect(afterSkip.artists['badshah']).toBe(-2);
    expect(afterSkip.tags['workout']).toBe(-1);
  });

  it('enforces variety rule: no more than 2 consecutive tracks by the same artist', () => {
    const tracks = Array.from({ length: 6 }, (_, i) => ({
      id: `t-${i}`,
      title: `Track ${i}`,
      cleanTitle: `Track ${i}`,
      artist: i < 4 ? 'Arijit Singh' : 'Atif Aslam',
      channelId: 'ch',
      channelTitle: 'ch',
      thumbnail: '',
      durationSec: 200,
      viewCount: 1000,
      ytTags: [],
      moodTags: ['romantic' as const],
      language: 'hi' as const,
      energy: 'low' as const,
      embeddable: true,
      playable: true,
      youtubeUrl: 'https://youtube.com/watch?v=1',
    }));

    const varied = applyVarietyRules(tracks, 6, 2);
    for (let i = 2; i < varied.length; i++) {
      const threeInRow =
        varied[i].artist === varied[i - 1].artist &&
        varied[i - 1].artist === varied[i - 2].artist;
      expect(threeInRow).toBe(false);
    }
  });

  it('increments CoPlay edges and boosts next recommendations', async () => {
    await recordCoPlay('rom-1', 'rom-2');
    await recordCoPlay('rom-1', 'rom-2');
    const edge = await CoPlayModel.findOne({ fromTrackId: 'rom-1', toTrackId: 'rom-2' });
    expect(edge?.weight).toBe(2);

    const boosts = await getCoPlayBoostMap('rom-1');
    expect(boosts.get('rom-2')).toBeGreaterThan(1.5);
  });

  it('keeps romantic mood flowing in /api/next and personalizes Made For You after likes/skips', async () => {
    await seedTestTracks();
    const mockFetch = vi.fn(async () => ({
      ok: true,
      json: async () => ({ items: [] }),
    })) as unknown as typeof fetch;
    const app = createApp(new YouTubeService(mockFetch));

    const reg = await request(app).post('/api/auth/register').send({
      email: 'vibe@example.com',
      password: 'Password123!',
      displayName: 'Vibe Listener',
    });
    const token = reg.body.data.accessToken as string;
    const userId = reg.body.data.user.id as string;

    // Cold start initially
    const cold = await getHomeRecommendations(userId);
    expect(cold.coldStart).toBe(true);

    // Like 5 romantic Arijit Singh songs
    for (let i = 1; i <= 5; i++) {
      await request(app)
        .put(`/api/likes/rom-${i}`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          snapshot: {
            title: `Romantic Song ${i}`,
            artist: 'Arijit Singh',
            thumbnail: '',
            durationSec: 220,
            moodTags: ['romantic'],
            language: 'hi',
          },
        });
    }

    // Skip 5 Badshah workout songs early
    for (let i = 1; i <= 5; i++) {
      await request(app)
        .post('/api/history')
        .set('Authorization', `Bearer ${token}`)
        .send({
          trackId: `work-${i}`,
          mood: 'workout',
          listenedSec: 5,
          listenedPct: 3,
          skipped: true,
          snapshot: {
            title: `Workout Song ${i}`,
            artist: 'Badshah',
            thumbnail: '',
            durationSec: 190,
            moodTags: ['workout'],
            language: 'hi',
          },
        });
    }

    // Next queue for romantic mood should return romantic tracks & exclude played/excluded
    const nextRes = await request(app)
      .get('/api/next?currentId=rom-1&mood=romantic&exclude=rom-2&limit=5')
      .set('Authorization', `Bearer ${token}`);
    expect(nextRes.status).toBe(200);
    const nextTracks = nextRes.body.data.tracks as Array<{
      id: string;
      moodTags: string[];
      isAuto: boolean;
    }>;
    expect(nextTracks.length).toBeGreaterThan(0);
    expect(nextTracks.map((t) => t.id)).not.toContain('rom-1');
    expect(nextTracks.map((t) => t.id)).not.toContain('rom-2');
    expect(nextTracks.every((t) => t.moodTags.includes('romantic'))).toBe(true);
    expect(nextTracks.every((t) => t.isAuto === true)).toBe(true);

    // Home recommendations now personalized to romantic / Arijit Singh
    const home = await getHomeRecommendations(userId);
    expect(home.coldStart).toBe(false);
    expect(home.sections.some((s) => s.id === 'made-for-you')).toBe(true);
    expect(home.sections.some((s) => s.title.includes('Arijit Singh'))).toBe(true);
  });
});
