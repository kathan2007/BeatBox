import type { MoodTag, Track, TrackEnergy, TrackLanguage } from '@beatbox/shared';
import { getEnv } from '../config/env.js';
import { logger } from '../config/logger.js';
import { SearchCacheModel } from '../models/SearchCache.js';
import { TrackModel } from '../models/Track.js';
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

export interface TrackFields {
  _id: string;
  title: string;
  cleanTitle: string;
  artist: string;
  channelId: string;
  channelTitle: string;
  thumbnail: string;
  durationSec: number;
  viewCount: number;
  ytTags?: string[];
  moodTags?: string[];
  language: TrackLanguage;
  energy: TrackEnergy;
  embeddable: boolean;
  playable: boolean;
}

export function serializeTrack(doc: TrackFields): Track {
  return {
    id: doc._id,
    title: doc.title,
    cleanTitle: doc.cleanTitle,
    artist: doc.artist,
    channelId: doc.channelId,
    channelTitle: doc.channelTitle,
    thumbnail: doc.thumbnail,
    durationSec: doc.durationSec,
    viewCount: doc.viewCount,
    ytTags: doc.ytTags ?? [],
    moodTags: (doc.moodTags ?? []) as MoodTag[],
    language: doc.language,
    energy: doc.energy,
    embeddable: doc.embeddable,
    playable: doc.playable,
    youtubeUrl: `https://www.youtube.com/watch?v=${doc._id}`,
  };
}

export function normalizeQueryKey(query: string): string {
  return query.trim().toLowerCase().replace(/\s+/g, ' ');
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
    query: string,
    options: {
      moodHint?: MoodTag;
      languageHint?: TrackLanguage;
      maxResults?: number;
      budgetOverride?: number;
    } = {}
  ): Promise<{ tracks: Track[]; degraded: boolean }> {
    const queryKey = normalizeQueryKey(query);

    const existingFlight = this.inFlight.get(queryKey);
    if (existingFlight) {
      const tracks = await existingFlight;
      return { tracks, degraded: false };
    }

    let degraded = false;
    const promise = (async () => {
      const cached = await SearchCacheModel.findOne({ queryKey }).lean();
      if (cached && cached.videoIds.length > 0) {
        const docs = await TrackModel.find({
          _id: { $in: cached.videoIds },
          playable: true,
          embeddable: true,
        }).lean();
        if (docs.length > 0) {
          const byId = new Map(docs.map((d) => [d._id, serializeTrack(d)]));
          return cached.videoIds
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
      searchUrl.searchParams.set('q', query);

      const searchJson = await this.fetchJson<{ items?: YouTubeSearchItem[] }>(
        searchUrl.toString()
      );
      await recordQuotaSpend('search.list', QUOTA_COSTS.SEARCH_LIST);

      const videoIds = (searchJson.items ?? [])
        .map((i) => i.id?.videoId)
        .filter((id): id is string => Boolean(id));

      if (videoIds.length === 0) {
        await SearchCacheModel.findOneAndUpdate(
          { queryKey },
          { $set: { videoIds: [], fetchedAt: new Date() } },
          { upsert: true }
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

        const doc = await TrackModel.findByIdAndUpdate(
          item.id,
          {
            $set: {
              title: rawTitle,
              cleanTitle,
              artist,
              channelId: item.snippet?.channelId ?? '',
              channelTitle,
              thumbnail,
              durationSec,
              viewCount: Number(item.statistics?.viewCount ?? 0),
              ytTags,
              moodTags,
              language,
              energy,
              embeddable: true,
              fetchedAt: new Date(),
            },
            $setOnInsert: {
              playable: true,
              playCount: 0,
            },
          },
          { upsert: true, new: true }
        ).lean();

        if (doc && doc.playable) {
          validTracks.push(serializeTrack(doc));
        }
      }

      await SearchCacheModel.findOneAndUpdate(
        { queryKey },
        {
          $set: {
            videoIds: validTracks.map((t) => t.id),
            fetchedAt: new Date(),
          },
        },
        { upsert: true }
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
    query: string,
    limit = 20,
    cursor?: string
  ): Promise<{ tracks: Track[]; degraded: boolean; nextCursor?: string }> {
    const skip = cursor ? Math.max(0, Number(cursor) || 0) : 0;
    const escaped = query.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'i');

    const localDocs = await TrackModel.find({
      playable: true,
      embeddable: true,
      $or: [
        { cleanTitle: regex },
        { title: regex },
        { artist: regex },
        { channelTitle: regex },
        { ytTags: regex },
      ],
    })
      .sort({ viewCount: -1 })
      .skip(skip)
      .limit(limit + 1)
      .lean();

    if (localDocs.length >= 8 || skip > 0) {
      const hasMore = localDocs.length > limit;
      const sliced = localDocs.slice(0, limit).map(serializeTrack);
      return {
        tracks: sliced,
        degraded: false,
        nextCursor: hasMore ? String(skip + limit) : undefined,
      };
    }

    // Fewer than 8 local results -> check cache or YouTube
    const ytRes = await this.fetchAndUpsertFromYouTube(query, { maxResults: 20 });
    const mergedMap = new Map<string, Track>();
    for (const d of localDocs) {
      mergedMap.set(d._id, serializeTrack(d));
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
