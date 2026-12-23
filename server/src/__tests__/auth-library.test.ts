import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { resetEnvCacheForTests } from '../config/env.js';

let mongod: MongoMemoryServer;
let app: ReturnType<typeof createApp>;

const sampleSnapshot = {
  title: 'Apna Bana Le',
  artist: 'Arijit Singh',
  thumbnail: 'https://i.ytimg.com/vi/test/hqdefault.jpg',
  durationSec: 220,
  moodTags: ['romantic' as const],
  language: 'hi' as const,
  energy: 'low' as const,
};

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.JWT_ACCESS_SECRET = 'test_access_secret_12345';
  process.env.JWT_REFRESH_SECRET = 'test_refresh_secret_12345';
  process.env.YOUTUBE_API_KEY = 'fake_yt_key';
  resetEnvCacheForTests();
  app = createApp();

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

async function registerUser(email: string, displayName = 'Tester') {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/register').send({
    email,
    password: 'Password123!',
    displayName,
  });
  return { agent, res };
}

describe('Auth, Playlists, Likes & Library Sync', () => {
  it('registers, logs in, rotates refresh token, and revokes on logout', async () => {
    const { agent, res: regRes } = await registerUser('alice@example.com', 'Alice');
    expect(regRes.status).toBe(201);
    expect(regRes.body.data.accessToken).toBeTruthy();
    expect(regRes.body.data.user.passwordHash).toBeUndefined();

    const refresh1 = await agent.post('/api/auth/refresh');
    expect(refresh1.status).toBe(200);
    expect(refresh1.body.data.accessToken).toBeTruthy();

    const logoutRes = await agent.post('/api/auth/logout');
    expect(logoutRes.status).toBe(200);

    const refreshAfterLogout = await agent.post('/api/auth/refresh');
    expect(refreshAfterLogout.status).toBe(401);
  });

  it('enforces playlist ownership and allows public playlist sharing', async () => {
    const { res: regA } = await registerUser('usera@example.com', 'User A');
    const { res: regB } = await registerUser('userb@example.com', 'User B');
    const tokenA = regA.body.data.accessToken as string;
    const tokenB = regB.body.data.accessToken as string;

    const createRes = await request(app)
      .post('/api/playlists')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'Hindi Romantic', isPublic: false });
    expect(createRes.status).toBe(201);
    const playlistId = createRes.body.data.playlist.id as string;

    const readB = await request(app)
      .get(`/api/playlists/${playlistId}`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(readB.status).toBe(403);

    const patchB = await request(app)
      .patch(`/api/playlists/${playlistId}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ name: 'Hacked' });
    expect(patchB.status).toBe(403);

    const pubPrivate = await request(app).get(`/api/public/playlists/${playlistId}`);
    expect(pubPrivate.status).toBe(404);

    await request(app)
      .patch(`/api/playlists/${playlistId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ isPublic: true });

    const pubOpen = await request(app).get(`/api/public/playlists/${playlistId}`);
    expect(pubOpen.status).toBe(200);
    expect(pubOpen.body.data.playlist.name).toBe('Hindi Romantic');
  });

  it('creates playlist, adds tracks, reorders, and persists order', async () => {
    const { res } = await registerUser('reorder@example.com');
    const token = res.body.data.accessToken as string;

    const pl = await request(app)
      .post('/api/playlists')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Gym Mix' });
    const pid = pl.body.data.playlist.id as string;

    for (const id of ['yt1', 'yt2', 'yt3']) {
      await request(app)
        .post(`/api/playlists/${pid}/tracks`)
        .set('Authorization', `Bearer ${token}`)
        .send({ trackId: id, snapshot: { ...sampleSnapshot, title: `Song ${id}` } });
    }

    const reorderRes = await request(app)
      .put(`/api/playlists/${pid}/order`)
      .set('Authorization', `Bearer ${token}`)
      .send({ trackIds: ['yt3', 'yt1', 'yt2'] });
    expect(reorderRes.status).toBe(200);
    expect(
      reorderRes.body.data.playlist.tracks.map((t: { trackId: string }) => t.trackId)
    ).toEqual(['yt3', 'yt1', 'yt2']);
  });

  it('handles likes idempotently and imports/exports library without duplicates', async () => {
    const { res } = await registerUser('sync@example.com');
    const token = res.body.data.accessToken as string;

    const like1 = await request(app)
      .put('/api/likes/yt-1')
      .set('Authorization', `Bearer ${token}`)
      .send({ snapshot: sampleSnapshot });
    expect(like1.status).toBe(200);
    expect(like1.body.data.alreadyLiked).toBe(false);

    const like2 = await request(app)
      .put('/api/likes/yt-1')
      .set('Authorization', `Bearer ${token}`)
      .send({ snapshot: sampleSnapshot });
    expect(like2.status).toBe(200);
    expect(like2.body.data.alreadyLiked).toBe(true);

    const importPayload = {
      likes: [
        { trackId: 'yt-1', snapshot: sampleSnapshot },
        { trackId: 'yt-2', snapshot: sampleSnapshot },
      ],
      playlists: [
        {
          name: 'Guest Mix',
          isPublic: false,
          tracks: [{ trackId: 'yt-2', snapshot: sampleSnapshot }],
        },
      ],
    };

    const imp1 = await request(app)
      .post('/api/library/import')
      .set('Authorization', `Bearer ${token}`)
      .send(importPayload);
    expect(imp1.body.data.importedLikes).toBe(1);
    expect(imp1.body.data.importedPlaylists).toBe(1);

    const imp2 = await request(app)
      .post('/api/library/import')
      .set('Authorization', `Bearer ${token}`)
      .send(importPayload);
    expect(imp2.body.data.importedLikes).toBe(0);
    expect(imp2.body.data.importedPlaylists).toBe(0);

    const exp = await request(app)
      .get('/api/library/export')
      .set('Authorization', `Bearer ${token}`);
    expect(exp.status).toBe(200);
    expect(exp.body.data.likes).toHaveLength(2);
    expect(exp.body.data.playlists).toHaveLength(1);
  });
});
