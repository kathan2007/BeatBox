import type { MoodTag, Track, TrackEnergy, TrackLanguage } from '@beatbox/shared';
import { getEnv } from '../config/env.js';
import { logger } from '../config/logger.js';
import { query } from '../db/index.js';
import {
  detectEnergy,
  detectLanguage,
  detectMoodTags,
  parseArtistAndTitle,
  parseIsoDuration,
} from './metadata-tagger.js';
import {
  canSpendQuota,
  QUOTA_COSTS,
  recordQuotaSpend,
} from './quota-manager.js';

const YT_API_BASE = 'https://www.googleapis.com/youtube/v3';
const MIN_DURATION_SEC = 60;
const MAX_DURATION_SEC = 720; // 12 minutes
const SEARCH_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export interface YouTubeSearchItem {
  id: { videoId?: string };
}

export interface YouTubeVideoItem {
  id: string;
  snippet?: {
    title?: string;
    description?: string;
    channelId?: string;
    channelTitle?: string;
    tags?: string[];
    thumbnails?: {
      high?: { url?: string };
      medium?: { url?: string };
      default?: { url?: string };
    };
  };
  contentDetails?: {
    duration?: string;
  };
  status?: {
    embeddable?: boolean;
  };
  statistics?: {
    viewCount?: string;
  };
}

export interface TrackRow {
  id: string;
  title: string;
  clean_title: string;
  artist: string;
  channel_id: string;
  channel_title: string;
  thumbnail: string;
  duration_sec: number;
  view_count: string | number;
  yt_tags: string[];
  mood_tags: string[];
  language: TrackLanguage;
  energy: TrackEnergy;
  embeddable: boolean;
  playable: boolean;
}

export function serializeTrack(row: TrackRow): Track {
  return {
    id: row.id,
    title: row.title,
    cleanTitle: row.clean_title,
    artist: row.artist,
    channelId: row.channel_id,
    channelTitle: row.channel_title,
    thumbnail: row.thumbnail,
    durationSec: Number(row.duration_sec),
    viewCount: Number(row.view_count),
    ytTags: row.yt_tags ?? [],
    moodTags: (row.mood_tags ?? []) as MoodTag[],
    language: row.language,
    energy: row.energy,
    embeddable: row.embeddable,
    playable: row.playable,
    youtubeUrl: `https://www.youtube.com/watch?v=${row.id}`,
  };
}

export function normalizeQueryKey(q: string): string {
  return q.trim().toLowerCase().replace(/\s+/g, ' ');
}

export class YouTubeService {
  private readonly inFlight = new Map<string, Promise<Track[]>>();
  private readonly fetchFn: typeof fetch;

  constructor(fetchFn: typeof fetch = fetch) {
    this.fetchFn = fetchFn;
  }

  private async fetchJson<T>(url: string): Promise<T> {
    const res = await this.fetchFn(url);
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`YouTube API HTTP ${res.status}: ${body.slice(0, 200)}`);
    }
    return (await res.json()) as T;
  }

  public async fetchAndUpsertFromYouTube(
    searchQuery: string,
    options: {
      moodHint?: MoodTag;
      languageHint?: TrackLanguage;
      maxResults?: number;
      budgetOverride?: number;
    } = {}
  ): Promise<{ tracks: Track[]; degraded: boolean }> {
    const queryKey = normalizeQueryKey(searchQuery);

    const existingFlight = this.inFlight.get(queryKey);
    if (existingFlight) {
      const tracks = await existingFlight;
      return { tracks, degraded: false };
    }

    let degraded = false;
    const promise = (async () => {
      const cacheCutoff = new Date(Date.now() - SEARCH_CACHE_TTL_MS);
      const cacheRes = await query<{ video_ids: string[] }>(
        'SELECT video_ids FROM search_cache WHERE query_key = $1 AND fetched_at >= $2',
        [queryKey, cacheCutoff]
      );

      const cachedIds = cacheRes.rows[0]?.video_ids ?? [];
      if (cachedIds.length > 0) {
        const placeholders = cachedIds.map((_, i) => `$${i + 1}`).join(', ');
        const docsRes = await query<TrackRow>(
          `SELECT * FROM tracks WHERE id IN (${placeholders}) AND playable = true AND embeddable = true`,
          cachedIds
        );
        if (docsRes.rows.length > 0) {
          const byId = new Map(docsRes.rows.map((r) => [r.id, serializeTrack(r)]));
          return cachedIds
            .map((id) => byId.get(id))
            .filter((t): t is Track => Boolean(t));
        }
      }

      const requiredUnits = QUOTA_COSTS.SEARCH_LIST + QUOTA_COSTS.VIDEOS_LIST;
      const allowed = await canSpendQuota(requiredUnits, options.budgetOverride);
      if (!allowed) {
        logger.warn({ queryKey }, 'YouTube daily quota budget reached; serving local tracks');
        degraded = true;
        return [];
      }

      const env = getEnv();
      const searchUrl = new URL(`${YT_API_BASE}/search`);
      searchUrl.searchParams.set('key', env.YOUTUBE_API_KEY);
      searchUrl.searchParams.set('part', 'snippet');
      searchUrl.searchParams.set('type', 'video');
      searchUrl.searchParams.set('videoCategoryId', '10');
      searchUrl.searchParams.set('videoEmbeddable', 'true');
      searchUrl.searchParams.set('videoSyndicated', 'true');
      searchUrl.searchParams.set('regionCode', 'IN');
      searchUrl.searchParams.set(
        'relevanceLanguage',
        options.languageHint === 'en' ? 'en' : 'hi'
      );
      searchUrl.searchParams.set('maxResults', String(options.maxResults ?? 20));
      searchUrl.searchParams.set('q', searchQuery);

      const searchJson = await this.fetchJson<{ items?: YouTubeSearchItem[] }>(
        searchUrl.toString()
      );
      await recordQuotaSpend('search.list', QUOTA_COSTS.SEARCH_LIST);

      const videoIds = (searchJson.items ?? [])
        .map((i) => i.id?.videoId)
        .filter((id): id is string => Boolean(id));

      if (videoIds.length === 0) {
        await query(
          `INSERT INTO search_cache (query_key, video_ids, fetched_at)
           VALUES ($1, '[]'::jsonb, NOW())
           ON CONFLICT (query_key)
           DO UPDATE SET video_ids = '[]'::jsonb, fetched_at = NOW()`,
          [queryKey]
        );
        return [];
      }

      const videosUrl = new URL(`${YT_API_BASE}/videos`);
      videosUrl.searchParams.set('key', env.YOUTUBE_API_KEY);
      videosUrl.searchParams.set('part', 'snippet,contentDetails,status,statistics');
      videosUrl.searchParams.set('id', videoIds.slice(0, 50).join(','));

      const videosJson = await this.fetchJson<{ items?: YouTubeVideoItem[] }>(
        videosUrl.toString()
      );
      await recordQuotaSpend('videos.list', QUOTA_COSTS.VIDEOS_LIST);

      const validTracks: Track[] = [];
      for (const item of videosJson.items ?? []) {
        const embeddable = item.status?.embeddable === true;
        const durationSec = parseIsoDuration(item.contentDetails?.duration ?? '');
        if (!embeddable) continue;
        if (durationSec < MIN_DURATION_SEC || durationSec > MAX_DURATION_SEC) continue;

        const rawTitle = item.snippet?.title ?? 'Untitled';
        const channelTitle = item.snippet?.channelTitle ?? 'Unknown';
        const { cleanTitle, artist } = parseArtistAndTitle(rawTitle, channelTitle);
        const ytTags = (item.snippet?.tags ?? []).slice(0, 20);
        const moodTags = detectMoodTags({
          title: rawTitle,
          description: item.snippet?.description,
          ytTags,
          channelTitle,
          queryMoodHint: options.moodHint,
        });
        const language = detectLanguage({
          title: rawTitle,
          description: item.snippet?.description,
          ytTags,
          channelTitle,
          queryLanguageHint: options.languageHint,
        });
        const energy = detectEnergy({
          title: rawTitle,
          ytTags,
          moodTags,
          durationSec,
        });

        const thumbnail =
          item.snippet?.thumbnails?.high?.url ||
          item.snippet?.thumbnails?.medium?.url ||
          item.snippet?.thumbnails?.default?.url ||
          `https://i.ytimg.com/vi/${item.id}/hqdefault.jpg`;

        const viewCount = Number(item.statistics?.viewCount ?? 0);

        const upsertRes = await query<TrackRow>(
          `INSERT INTO tracks (
             id, title, clean_title, artist, channel_id, channel_title,
             thumbnail, duration_sec, view_count, yt_tags, mood_tags,
             language, energy, embeddable, playable, fetched_at, play_count
           ) VALUES (
             $1, $2, $3, $4, $5, $6,
             $7, $8, $9, $10::jsonb, $11::jsonb,
             $12, $13, true, true, NOW(), 0
           )
           ON CONFLICT (id)
           DO UPDATE SET
             title = EXCLUDED.title,
             clean_title = EXCLUDED.clean_title,
             artist = EXCLUDED.artist,
             channel_id = EXCLUDED.channel_id,
             channel_title = EXCLUDED.channel_title,
             thumbnail = EXCLUDED.thumbnail,
             duration_sec = EXCLUDED.duration_sec,
             view_count = EXCLUDED.view_count,
             yt_tags = EXCLUDED.yt_tags,
             mood_tags = EXCLUDED.mood_tags,
             language = EXCLUDED.language,
             energy = EXCLUDED.energy,
             embeddable = true,
             fetched_at = NOW()
           RETURNING *`,
          [
            item.id,
            rawTitle,
            cleanTitle,
            artist,
            item.snippet?.channelId ?? '',
            channelTitle,
            thumbnail,
            durationSec,
            viewCount,
            JSON.stringify(ytTags),
            JSON.stringify(moodTags),
            language,
            energy,
          ]
        );

        const row = upsertRes.rows[0];
        if (row && row.playable) {
          validTracks.push(serializeTrack(row));
        }
      }

      await query(
        `INSERT INTO search_cache (query_key, video_ids, fetched_at)
         VALUES ($1, $2::jsonb, NOW())
         ON CONFLICT (query_key)
         DO UPDATE SET video_ids = EXCLUDED.video_ids, fetched_at = NOW()`,
        [queryKey, JSON.stringify(validTracks.map((t) => t.id))]
      );

      return validTracks;
    })().finally(() => {
      this.inFlight.delete(queryKey);
    });

    this.inFlight.set(queryKey, promise);

    try {
      const tracks = await promise;
      return { tracks, degraded };
    } catch (err) {
      logger.warn({ err, queryKey }, 'YouTube upstream search failed');
      return { tracks: [], degraded: true };
    }
  }

  public async search(
    searchQuery: string,
    limit = 20,
    cursor?: string
  ): Promise<{ tracks: Track[]; degraded: boolean; nextCursor?: string }> {
    const offset = cursor ? Math.max(0, Number(cursor) || 0) : 0;
    const likePattern = `%${searchQuery.trim()}%`;

    const localRes = await query<TrackRow>(
      `SELECT * FROM tracks
       WHERE playable = true AND embeddable = true
         AND (
           clean_title ILIKE $1
           OR title ILIKE $1
           OR artist ILIKE $1
           OR channel_title ILIKE $1
           OR yt_tags::text ILIKE $1
         )
       ORDER BY view_count DESC
       LIMIT $2 OFFSET $3`,
      [likePattern, limit + 1, offset]
    );

    if (localRes.rows.length >= 8 || offset > 0) {
      const hasMore = localRes.rows.length > limit;
      const sliced = localRes.rows.slice(0, limit).map(serializeTrack);
      return {
        tracks: sliced,
        degraded: false,
        nextCursor: hasMore ? String(offset + limit) : undefined,
      };
    }

    const ytRes = await this.fetchAndUpsertFromYouTube(searchQuery, { maxResults: 20 });
    const mergedMap = new Map<string, Track>();
    for (const r of localRes.rows) {
      mergedMap.set(r.id, serializeTrack(r));
    }
    for (const t of ytRes.tracks) {
      mergedMap.set(t.id, t);
    }

    return {
      tracks: Array.from(mergedMap.values()).slice(0, limit),
      degraded: ytRes.degraded,
    };
  }
}

export const defaultYouTubeService = new YouTubeService();
