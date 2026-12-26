import type {
  MoodTag,
  RecommendationSection,
  RecommendationsHomeResponse,
  Track,
  TrackLanguage,
  TrackSnapshot,
} from '@beatbox/shared';
import { logger } from '../config/logger.js';
import { query } from '../db/index.js';
import { getCoPlayBoostMap } from './coplay-service.js';
import { getDecayedTasteProfile, getTopKeys } from './taste-engine.js';
import { serializeTrack, type TrackRow, YouTubeService } from './youtube-service.js';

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
    const last = result[result.length - 1];
    const secondLast = result[result.length - 2];

    const lastArtist = last?.artist.toLowerCase();
    const secondLastArtist = secondLast?.artist.toLowerCase();
    const blockedArtist =
      maxConsecutiveArtist === 2 && lastArtist && lastArtist === secondLastArtist
        ? lastArtist
        : null;

    const lastChannel = last?.channelId;
    const secondLastChannel = secondLast?.channelId;
    const blockedChannel =
      lastChannel && lastChannel === secondLastChannel ? lastChannel : null;

    let pickIdx = remaining.findIndex(
      (t) =>
        (!blockedArtist || t.artist.toLowerCase() !== blockedArtist) &&
        (!blockedChannel || t.channelId !== blockedChannel)
    );

    if (pickIdx < 0 && blockedArtist) {
      pickIdx = remaining.findIndex(
        (t) => t.artist.toLowerCase() !== blockedArtist
      );
    }

    if (pickIdx >= 0) {
      result.push(remaining.splice(pickIdx, 1)[0]);
    } else {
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
    tasteScore += Math.max(-10, Math.min(22, rawTaste * 0.3));
  } else if (currentTrack && artistKey === currentTrack.artist.toLowerCase()) {
    tasteScore += 8;
  }

  tasteScore += Math.min(8, coPlayBoost * 2);

  const neverPlayed = !playedIds.has(track.id);
  const differentChannel =
    currentTrack && track.channelId && currentTrack.channelId
      ? track.channelId !== currentTrack.channelId
      : false;
  const adjacentArtist =
    likedArtists.has(artistKey) ||
    coPlayBoost > 0;
  const viewPrior = Math.min(6, Math.log10(Math.max(10, track.viewCount)) * 0.8);
  const isDiscovery = neverPlayed && track.moodTags.includes(sessionMood) && artistAffinity <= 0;
  const discoveryScore =
    (neverPlayed ? 10 : 0) +
    (differentChannel ? 6 : 0) +
    (adjacentArtist ? 4 : 0) +
    viewPrior;

  const totalScore = vibeScore + tasteScore + discoveryScore;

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

async function maybeTriggerRefill(
  ytService: YouTubeService,
  params: {
    mood: MoodTag;
    language: TrackLanguage;
    userId?: string;
    awaitResult?: boolean;
  }
): Promise<void> {
  const day = new Date().toISOString().slice(0, 10);
  const key = `${params.userId ?? 'guest'}:${day}`;
  const used = refillCounter.get(key) ?? 0;
  if (used >= MAX_REFILLS_PER_USER_DAY) return;

  refillCounter.set(key, used + 1);
  const langWord = params.language === 'hi' ? 'hindi' : params.language === 'pa' ? 'punjabi' : 'english';
  const q =
    params.mood === 'workout'
      ? `bollywood ${langWord} workout gym motivation songs dangal sultan`
      : `${params.mood} ${langWord} bollywood hit songs`;

  const promise = ytService
    .fetchAndUpsertFromYouTube(q, {
      moodHint: params.mood,
      languageHint: params.language,
      maxResults: 15,
    })
    .then(() => undefined)
    .catch((err) => {
      logger.warn({ err, q }, 'Mood refill failed');
    });

  if (params.awaitResult) {
    await promise;
  }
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
  const currentRes = params.currentId
    ? await query<TrackRow>('SELECT * FROM tracks WHERE id = $1', [params.currentId])
    : null;
  const currentTrack = currentRes?.rows[0] ? serializeTrack(currentRes.rows[0]) : undefined;
  const sessionMood: MoodTag = params.mood ?? currentTrack?.moodTags[0] ?? 'chill';

  const excludeSet = new Set<string>(params.excludeIds);
  if (params.currentId) excludeSet.add(params.currentId);

  const [tasteProfile, coPlayMap, userHistoryRes, userLikesRes] = await Promise.all([
    params.userId ? getDecayedTasteProfile(params.userId) : Promise.resolve(null),
    getCoPlayBoostMap(params.currentId),
    params.userId
      ? query<{ track_id: string }>(
          'SELECT track_id FROM history WHERE user_id = $1 ORDER BY played_at DESC LIMIT 50',
          [params.userId]
        )
      : Promise.resolve({ rows: [] as { track_id: string }[] }),
    params.userId
      ? query<{ snapshot: TrackSnapshot }>(
          'SELECT snapshot FROM likes WHERE user_id = $1',
          [params.userId]
        )
      : Promise.resolve({ rows: [] as { snapshot: TrackSnapshot }[] }),
  ]);

  const playedIds = new Set<string>([
    ...excludeSet,
    ...userHistoryRes.rows.map((h) => h.track_id),
  ]);
  const likedArtists = new Set(
    userLikesRes.rows.map((l) => l.snapshot.artist.toLowerCase())
  );

  const excludeArr = Array.from(excludeSet);
  const moodPattern = `%"${sessionMood}"%`;

  let candidatesRes = await query<TrackRow>(
    `SELECT * FROM tracks
     WHERE playable = true AND embeddable = true
       AND NOT (id = ANY($1::text[]))
       AND mood_tags::text ILIKE $2
     ORDER BY view_count DESC
     LIMIT 60`,
    [excludeArr, moodPattern]
  );

  let candidates = candidatesRes.rows;

  const diverseCandidates = currentTrack
    ? candidates.filter((c) => c.channel_id !== currentTrack.channelId)
    : candidates;

  if (diverseCandidates.length < 6) {
    await maybeTriggerRefill(ytService, {
      mood: sessionMood,
      language: currentTrack?.language ?? 'hi',
      userId: params.userId,
      awaitResult: true,
    });
    candidatesRes = await query<TrackRow>(
      `SELECT * FROM tracks
       WHERE playable = true AND embeddable = true
         AND NOT (id = ANY($1::text[]))
         AND mood_tags::text ILIKE $2
       ORDER BY view_count DESC
       LIMIT 60`,
      [excludeArr, moodPattern]
    );
    candidates = candidatesRes.rows;
  } else if (candidates.length < 15) {
    void maybeTriggerRefill(ytService, {
      mood: sessionMood,
      language: currentTrack?.language ?? 'hi',
      userId: params.userId,
      awaitResult: false,
    });
  }

  if (candidates.length < params.limit) {
    const excludePlus = [...excludeArr, ...candidates.map((c) => c.id)];
    const adjMoods = ADJACENT_MOODS[sessionMood] ?? ['chill'];
    const extraRes = await query<TrackRow>(
      `SELECT * FROM tracks
       WHERE playable = true AND embeddable = true
         AND NOT (id = ANY($1::text[]))
       ORDER BY view_count DESC
       LIMIT 60`,
      [excludePlus]
    );
    const adjFiltered = extraRes.rows
      .filter((r) => (r.mood_tags ?? []).some((m) => adjMoods.includes(m as MoodTag)))
      .slice(0, params.limit - candidates.length);
    candidates = [...candidates, ...adjFiltered];
  }

  let degraded = false;
  if (candidates.length === 0) {
    degraded = true;
    const fallbackRes = await query<TrackRow>(
      `SELECT * FROM tracks
       WHERE playable = true AND embeddable = true
         AND id <> $1
       ORDER BY view_count DESC
       LIMIT 30`,
      [params.currentId ?? '']
    );
    candidates = fallbackRes.rows;
  }

  const scored = candidates.map((row) => {
    const track = serializeTrack(row);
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

  const combined: Track[] = [];
  let eIdx = 0;
  let dIdx = 0;
  while (
    combined.length < params.limit * 2 &&
    (eIdx < exploitPicks.length || dIdx < discoveryPicks.length)
  ) {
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

  const [profile, likesRes, historyRes] = await Promise.all([
    getDecayedTasteProfile(userId),
    query<{ track_id: string }>('SELECT track_id FROM likes WHERE user_id = $1', [userId]),
    query<{ track_id: string }>(
      'SELECT track_id FROM history WHERE user_id = $1 ORDER BY played_at DESC LIMIT 50',
      [userId]
    ),
  ]);

  const topTags = profile ? getTopKeys(profile.tags, 3) : [];
  const topArtists = profile ? getTopKeys(profile.artists, 2) : [];

  if (!profile || (topTags.length === 0 && topArtists.length === 0)) {
    return { sections: [], coldStart: true };
  }

  const excludeIds = [
    ...likesRes.rows.map((l) => l.track_id),
    ...historyRes.rows.map((h) => h.track_id),
  ];

  // Fetch playable pool and filter mood_tags cleanly
  const poolRes = await query<TrackRow>(
    `SELECT * FROM tracks
     WHERE playable = true AND embeddable = true
       AND NOT (id = ANY($1::text[]))
     ORDER BY view_count DESC
     LIMIT 100`,
    [excludeIds]
  );

  const exploitDocs = poolRes.rows
    .filter((r) => (r.mood_tags ?? []).some((t) => topTags.includes(t)))
    .slice(0, 14);
  const exploitIds = new Set(exploitDocs.map((d) => d.id));

  const adjacentMoods = Array.from(
    new Set(topTags.flatMap((t) => ADJACENT_MOODS[t] ?? ['chill']))
  );
  const exploreDocs = poolRes.rows
    .filter(
      (r) =>
        !exploitIds.has(r.id) &&
        (r.mood_tags ?? []).some((t) => adjacentMoods.includes(t as MoodTag))
    )
    .slice(0, 8);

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

  for (const artistKey of topArtists.slice(0, 2)) {
    const artistRes = await query<TrackRow>(
      `SELECT * FROM tracks
       WHERE playable = true AND embeddable = true
         AND artist ILIKE $1
       ORDER BY view_count DESC
       LIMIT 10`,
      [`%${artistKey}%`]
    );
    if (artistRes.rows.length > 0) {
      sections.push({
        id: `artist-${artistKey}`,
        title: `Because you listened to ${artistRes.rows[0].artist}`,
        tracks: artistRes.rows.map(serializeTrack),
      });
    }
  }

  const primaryMood = topTags[0];
  if (primaryMood) {
    const moodRes = await query<TrackRow>(
      `SELECT * FROM tracks
       WHERE playable = true AND embeddable = true
         AND mood_tags::text ILIKE $1
       ORDER BY view_count DESC
       LIMIT 12`,
      [`%"${primaryMood}"%`]
    );
    if (moodRes.rows.length > 0) {
      sections.push({
        id: `more-${primaryMood}`,
        title: `More ${primaryMood.charAt(0).toUpperCase() + primaryMood.slice(1)} for you`,
        tracks: moodRes.rows.map(serializeTrack),
      });
    }
  }

  if ((profile.tags['workout'] ?? 0) > 0) {
    const workoutRes = await query<TrackRow>(
      `SELECT * FROM tracks
       WHERE playable = true AND embeddable = true
         AND mood_tags::text ILIKE '%"workout"%'
       ORDER BY view_count DESC
       LIMIT 12`
    );
    if (workoutRes.rows.length > 0) {
      sections.push({
        id: 'your-workout-mix',
        title: 'Your Workout Mix',
        tracks: workoutRes.rows.map(serializeTrack),
      });
    }
  }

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
