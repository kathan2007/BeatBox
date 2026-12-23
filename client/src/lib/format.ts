import type { Track, TrackSnapshot } from '@beatbox/shared';

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function getTimeOfDayGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

export function trackToSnapshot(track: Track): TrackSnapshot {
  return {
    title: track.cleanTitle || track.title,
    artist: track.artist,
    thumbnail: track.thumbnail,
    durationSec: track.durationSec,
    moodTags: track.moodTags,
    language: track.language,
    energy: track.energy,
  };
}

export function snapshotToTrack(trackId: string, s: TrackSnapshot): Track {
  return {
    id: trackId,
    title: s.title,
    cleanTitle: s.title,
    artist: s.artist,
    channelId: '',
    channelTitle: s.artist,
    thumbnail: s.thumbnail ?? '',
    durationSec: s.durationSec ?? 0,
    viewCount: 0,
    ytTags: [],
    moodTags: s.moodTags ?? ['chill'],
    language: s.language ?? 'hi',
    energy: s.energy ?? 'medium',
    embeddable: true,
    playable: true,
    youtubeUrl: `https://www.youtube.com/watch?v=${trackId}`,
  };
}
