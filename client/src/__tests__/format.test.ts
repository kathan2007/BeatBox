import { describe, expect, it } from 'vitest';
import { formatDuration, snapshotToTrack, trackToSnapshot } from '../lib/format';

describe('client format helpers', () => {
  it('formats durations as m:ss', () => {
    expect(formatDuration(0)).toBe('0:00');
    expect(formatDuration(65)).toBe('1:05');
    expect(formatDuration(214)).toBe('3:34');
    expect(formatDuration(-5)).toBe('0:00');
  });

  it('converts between YouTube Track and TrackSnapshot cleanly', () => {
    const track = {
      id: 'dQw4w9WgXcQ',
      title: 'Kesariya (Official Video)',
      cleanTitle: 'Kesariya',
      artist: 'Arijit Singh',
      channelId: 'ch-1',
      channelTitle: 'Sony Music India',
      thumbnail: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
      durationSec: 250,
      viewCount: 1000000,
      ytTags: ['hindi'],
      moodTags: ['romantic' as const],
      language: 'hi' as const,
      energy: 'low' as const,
      embeddable: true,
      playable: true,
      youtubeUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    };
    const snap = trackToSnapshot(track);
    const restored = snapshotToTrack('dQw4w9WgXcQ', snap);
    expect(restored.id).toBe('dQw4w9WgXcQ');
    expect(restored.cleanTitle).toBe('Kesariya');
    expect(restored.moodTags).toEqual(['romantic']);
  });
});
