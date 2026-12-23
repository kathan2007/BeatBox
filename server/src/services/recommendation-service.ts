import type {
  MoodTag,
  RecommendationSection,
  RecommendationsHomeResponse,
  Track,
  TrackLanguage,
} from '@beatbox/shared';
import { logger } from '../config/logger.js';
import { HistoryModel } from '../models/History.js';
import { LikeModel } from '../models/Like.js';
import { TrackModel } from '../models/Track.js';
import { getCoPlayBoostMap } from './coplay-service.js';
import { getDecayedTasteProfile, getTopKeys } from './taste-engine.js';
import { serializeTrack, YouTubeService } from './youtube-service.js';

const MAX_REFILLS_PER_USER_DAY = 3;
const refillCounter = new Map<string, number>();

const ADJACENT_MOODS: Record<string, MoodTag[]> = {
  romantic: ['chill', 'sad'],
  workout: ['party', 'motivational'],
  sad: ['chill', 'romantic'],
  party: ['workout', 'chill'],
  chill: ['romantic', 'sad'],
  devotional: ['chill', 'motivational'],
  motivational: ['workout', 'party'],
};

export function applyVarietyRules(
  scoredTracks: Track[],
  limit: number,
  maxConsecutiveArtist = 2
): Track[] {
  const result: Track[] = [];
  const remaining = [...scoredTracks];

  while (result.length < limit && remaining.length > 0) {
    const lastArtist = result[result.length - 1]?.artist.toLowerCase();
    const secondLastArtist = result[result.length - 2]?.artist.toLowerCase();
    const blockedArtist =
      maxConsecutiveArtist === 2 && lastArtist && lastArtist === secondLastArtist
        ? lastArtist
        : null;

    const pickIdx = remaining.findIndex(
      (t) => !blockedArtist || t.artist.toLowerCase() !== blockedArtist
    );

    if (pickIdx >= 0) {
      result.push(remaining.splice(pickIdx, 1)[0]);
    } else {
      // Only blocked artist remains; stop or append if nothing else
      result.push(remaining.shift()!);
    }
  }

  return result;
}

export function scoreCandidateTrack(params: {
  track: Track;
  sessionMood: MoodTag;
  currentTrack?: Track;
  tasteProfile?: {
    artists: Record<string, number>;
    tags: Record<string, number>;
    languages: Record<string, number>;
  } | null;
  coPlayBoost: number;
  playedIds: Set<string>;
  likedArtists: Set<string>;
}): { score: number; isDiscovery: boolean; reason: string } {
  const { track, sessionMood, currentTrack, tasteProfile, coPlayBoost, playedIds, likedArtists } =
    params;

  // 1) 50% Session Vibe (0..50)
  let vibeScore = 0;
  if (track.moodTags.includes(sessionMood)) {
    vibeScore += 32;
  } else if (
    (ADJACENT_MOODS[sessionMood] ?? []).some((m) => track.moodTags.includes(m))
  ) {
    vibeScore += 12;
  }

  if (currentTrack) {
    if (track.energy === currentTrack.energy) vibeScore += 10;
    else if (
      (track.energy === 'medium' && currentTrack.energy !== 'medium') ||
      (currentTrack.energy === 'medium' && track.energy !== 'medium')
    ) {
      vibeScore += 5;
    }
    if (track.language === currentTrack.language) vibeScore += 8;
  } else {
    vibeScore += 10;
  }

  // 2) 30% Taste Match (0..30, can go negative if artist/tag penalized)
  let tasteScore = 0;
  const artistKey = track.artist.toLowerCase();
  const artistAffinity = tasteProfile?.artists[artistKey] ?? 0;

  if (tasteProfile) {
    const tagAvg =
      track.moodTags.length > 0
        ? track.moodTags.reduce((sum, t) => sum + (tasteProfile.tags[t] ?? 0), 0) /
          track.moodTags.length
        : 0;
    const langAffinity = tasteProfile.languages[track.language] ?? 0;
    const rawTaste = artistAffinity * 0.5 + tagAvg * 0.35 + langAffinity * 0.15;
    // Normalize [-20..100] roughly to [-10..22]
    tasteScore += Math.max(-10, Math.min(22, rawTaste * 0.3));
  } else if (currentTrack && artistKey === currentTrack.artist.toLowerCase()) {
    tasteScore += 8;
  }

  // Co-play edge boost (up to +8)
  tasteScore += Math.min(8, coPlayBoost * 2);

  // 3) 20% Discovery (0..20)
  const neverPlayed = !playedIds.has(track.id);
  const adjacentArtist =
    likedArtists.has(artistKey) ||
    (currentTrack ? track.channelId === currentTrack.channelId : false) ||
    coPlayBoost > 0;
  const viewPrior = Math.min(6, Math.log10(Math.max(10, track.viewCount)) * 0.8);
  const isDiscovery = neverPlayed && track.moodTags.includes(sessionMood) && artistAffinity <= 0;
  const discoveryScore =
    (neverPlayed ? 10 : 0) + (adjacentArtist ? 4 : 0) + viewPrior;

  const totalScore = vibeScore + tasteScore + discoveryScore;

  // Build human-readable "Why this song?" reason
  const reasons: string[] = [`${sessionMood.charAt(0).toUpperCase() + sessionMood.slice(1)} mood`];
  if (artistAffinity >= 3) {
    reasons.push(`you like ${track.artist}`);
  } else if (coPlayBoost > 0) {
    reasons.push('frequently played next');
  } else if (isDiscovery) {
    reasons.push('new discovery');
  }

  return {
    score: totalScore,
    isDiscovery,
    reason: reasons.join(' • '),
  };
}

function maybeTriggerBackgroundRefill(
  ytService: YouTubeService,
  params: {
    mood: MoodTag;
    language: TrackLanguage;
    artist?: string;
    userId?: string;
  }
) {
  const day = new Date().toISOString().slice(0, 10);
  const key = `${params.userId ?? 'guest'}:${day}`;
  const used = refillCounter.get(key) ?? 0;
  if (used >= MAX_REFILLS_PER_USER_DAY) return;

  refillCounter.set(key, used + 1);
  const langWord = params.language === 'hi' ? 'hindi' : params.language === 'pa' ? 'punjabi' : 'english';
  const query = params.artist
    ? `${params.mood} ${langWord} songs like ${params.artist}`
    : `${params.mood} ${langWord} songs`;

  ytService
    .fetchAndUpsertFromYouTube(query, {
      moodHint: params.mood,
      languageHint: params.language,
      maxResults: 15,
    })
    .catch((err) => {
      logger.warn({ err, query }, 'Background mood refill failed');
    });
}

export async function getNextQueueTracks(
  ytService: YouTubeService,
  params: {
    currentId?: string;
    mood?: MoodTag;
    excludeIds: string[];
    limit: number;
    userId?: string;
  }
): Promise<{ tracks: Track[]; degraded: boolean }> {
  const currentDoc = params.currentId
    ? await TrackModel.findById(params.currentId).lean()
    : null;
  const currentTrack = currentDoc ? serializeTrack(currentDoc) : undefined;
  const sessionMood: MoodTag =
    params.mood ?? currentTrack?.moodTags[0] ?? 'chill';

  const excludeSet = new Set<string>(params.excludeIds);
  if (params.currentId) excludeSet.add(params.currentId);

  const [tasteProfile, coPlayMap, userHistory, userLikes] = await Promise.all([
    params.userId ? getDecayedTasteProfile(params.userId) : Promise.resolve(null),
    getCoPlayBoostMap(params.currentId),
    params.userId
      ? HistoryModel.find({ userId: params.userId })
          .sort({ playedAt: -1 })
          .limit(50)
          .select('trackId')
          .lean()
      : Promise.resolve([]),
    params.userId
      ? LikeModel.find({ userId: params.userId }).select('snapshot.artist').lean()
      : Promise.resolve([]),
  ]);

  const playedIds = new Set<string>([
    ...excludeSet,
    ...userHistory.map((h) => h.trackId),
  ]);
  const likedArtists = new Set(
    userLikes.map((l) => l.snapshot.artist.toLowerCase())
  );

  // Pull candidate pool (~60 tracks) from local DB
  let candidates = await TrackModel.find({
    _id: { $nin: Array.from(excludeSet) },
    playable: true,
    embeddable: true,
    moodTags: sessionMood,
  })
    .sort({ viewCount: -1 })
    .limit(60)
    .lean();

  // Trigger background refill if < 15 unplayed candidates remain for sessionMood
  if (candidates.length < 15) {
    maybeTriggerBackgroundRefill(ytService, {
      mood: sessionMood,
      language: currentTrack?.language ?? 'hi',
      artist: currentTrack?.artist,
      userId: params.userId,
    });
  }

  // If mood pool is thin, widen to adjacent moods or all playable tracks
  if (candidates.length < params.limit) {
    const extra = await TrackModel.find({
      _id: { $nin: [...Array.from(excludeSet), ...candidates.map((c) => c._id)] },
      playable: true,
      embeddable: true,
    })
      .sort({ viewCount: -1 })
      .limit(60 - candidates.length)
      .lean();
    candidates = [...candidates, ...extra];
  }

  // Quota-exhausted relaxation: if still empty, allow older played tracks (except currentId)
  let degraded = false;
  if (candidates.length === 0) {
    degraded = true;
    candidates = await TrackModel.find({
      _id: { $ne: params.currentId ?? '' },
      playable: true,
      embeddable: true,
    })
      .sort({ viewCount: -1 })
      .limit(30)
      .lean();
  }

  const scored = candidates.map((doc) => {
    const track = serializeTrack(doc);
    const s = scoreCandidateTrack({
      track,
      sessionMood,
      currentTrack,
      tasteProfile,
      coPlayBoost: coPlayMap.get(track.id) ?? 0,
      playedIds,
      likedArtists,
    });
    return {
      track: { ...track, isAuto: true, reason: s.reason },
      score: s.score,
      isDiscovery: s.isDiscovery,
    };
  });

  scored.sort((a, b) => b.score - a.score);

  // Reserve ~20% of batch for discovery tracks
  const discoveryTarget = Math.max(1, Math.round(params.limit * 0.2));
  const discoveryPicks = scored
    .filter((s) => s.isDiscovery)
    .slice(0, discoveryTarget)
    .map((s) => s.track);
  const discoveryIds = new Set(discoveryPicks.map((t) => t.id));
  const exploitPicks = scored
    .filter((s) => !discoveryIds.has(s.track.id))
    .slice(0, params.limit * 2)
    .map((s) => s.track);

  // Interleave discovery picks naturally into the batch
  const combined: Track[] = [];
  let eIdx = 0;
  let dIdx = 0;
  while (combined.length < params.limit * 2 && (eIdx < exploitPicks.length || dIdx < discoveryPicks.length)) {
    for (let k = 0; k < 4 && eIdx < exploitPicks.length; k++) {
      combined.push(exploitPicks[eIdx++]);
    }
    if (dIdx < discoveryPicks.length) {
      combined.push(discoveryPicks[dIdx++]);
    }
  }

  const finalQueue = applyVarietyRules(combined, params.limit, 2);
  return { tracks: finalQueue, degraded };
}

export async function getHomeRecommendations(
  userId?: string
): Promise<RecommendationsHomeResponse> {
  if (!userId) {
    return { sections: [], coldStart: true };
  }

  const [profile, likes, history] = await Promise.all([
    getDecayedTasteProfile(userId),
    LikeModel.find({ userId }).select('trackId').lean(),
    HistoryModel.find({ userId })
      .sort({ playedAt: -1 })
      .limit(50)
      .select('trackId snapshot completed')
      .lean(),
  ]);

  const topTags = profile ? getTopKeys(profile.tags, 3) : [];
  const topArtists = profile ? getTopKeys(profile.artists, 2) : [];

  if (!profile || (topTags.length === 0 && topArtists.length === 0)) {
    return { sections: [], coldStart: true };
  }

  const excludeIds = [
    ...likes.map((l) => l.trackId),
    ...history.map((h) => h.trackId),
  ];

  // 1) Made For You (70% exploit / 30% explore)
  const exploitDocs = await TrackModel.find({
    _id: { $nin: excludeIds },
    playable: true,
    embeddable: true,
    moodTags: { $in: topTags },
  })
    .sort({ viewCount: -1 })
    .limit(14)
    .lean();

  const adjacentMoods = Array.from(
    new Set(topTags.flatMap((t) => ADJACENT_MOODS[t] ?? ['chill']))
  );
  const exploreDocs = await TrackModel.find({
    _id: { $nin: [...excludeIds, ...exploitDocs.map((d) => d._id)] },
    playable: true,
    embeddable: true,
    moodTags: { $in: adjacentMoods },
  })
    .sort({ viewCount: -1 })
    .limit(8)
    .lean();

  const madeForYou = [
    ...exploitDocs.slice(0, 10).map(serializeTrack),
    ...exploreDocs.slice(0, 4).map(serializeTrack),
  ];

  const sections: RecommendationSection[] = [];
  if (madeForYou.length > 0) {
    sections.push({
      id: 'made-for-you',
      title: 'Made For You',
      subtitle: `Tailored to ${topTags.slice(0, 2).join(', ')}`,
      tracks: madeForYou,
    });
  }

  // 2) Because you listened to {artist}
  for (const artistKey of topArtists.slice(0, 2)) {
    const artistDocs = await TrackModel.find({
      playable: true,
      embeddable: true,
      artist: new RegExp(artistKey.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'),
    })
      .sort({ viewCount: -1 })
      .limit(10)
      .lean();
    if (artistDocs.length > 0) {
      sections.push({
        id: `artist-${artistKey}`,
        title: `Because you listened to ${artistDocs[0].artist}`,
        tracks: artistDocs.map(serializeTrack),
      });
    }
  }

  // 3) More {mood} for you
  const primaryMood = topTags[0];
  if (primaryMood) {
    const moodDocs = await TrackModel.find({
      playable: true,
      embeddable: true,
      moodTags: primaryMood,
    })
      .sort({ viewCount: -1 })
      .limit(12)
      .lean();
    if (moodDocs.length > 0) {
      sections.push({
        id: `more-${primaryMood}`,
        title: `More ${primaryMood.charAt(0).toUpperCase() + primaryMood.slice(1)} for you`,
        tracks: moodDocs.map(serializeTrack),
      });
    }
  }

  // 4) Your Workout Mix (if workout tag positive)
  if ((profile.tags['workout'] ?? 0) > 0) {
    const workoutDocs = await TrackModel.find({
      playable: true,
      embeddable: true,
      moodTags: 'workout',
    })
      .sort({ viewCount: -1 })
      .limit(12)
      .lean();
    if (workoutDocs.length > 0) {
      sections.push({
        id: 'your-workout-mix',
        title: 'Your Workout Mix',
        tracks: workoutDocs.map(serializeTrack),
      });
    }
  }

  // 5) Discover something new (explore only)
  if (exploreDocs.length > 0) {
    sections.push({
      id: 'discover-new',
      title: 'Discover Something New',
      subtitle: `Exploring ${adjacentMoods.slice(0, 2).join(' & ')}`,
      tracks: exploreDocs.map(serializeTrack),
    });
  }

  return {
    sections,
    coldStart: sections.length === 0,
  };
}
