import type { MoodId, Track } from '@beatbox/shared';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  type ReactNode,
} from 'react';
import toast from 'react-hot-toast';
import { useYouTubePlayer } from '../../hooks/use-youtube-player';
import { apiRequest } from '../../lib/api';
import { trackToSnapshot } from '../../lib/format';
import { useAuthStore } from '../../stores/auth-store';
import { useGuestLibraryStore } from '../../stores/guest-library-store';
import { usePlayerStore } from '../../stores/player-store';

interface PlayerContextValue {
  playerContainerRef: React.RefObject<HTMLDivElement>;
  seekTo: (seconds: number) => void;
  startMoodMode: (mood: MoodId) => Promise<void>;
  openShortcutsModal: () => void;
}

const PlayerContext = createContext<PlayerContextValue | null>(null);

export function usePlayerActions(): PlayerContextValue {
  const ctx = useContext(PlayerContext);
  if (!ctx) throw new Error('usePlayerActions must be used inside PlayerProvider');
  return ctx;
}

export function PlayerProvider({
  children,
  onOpenShortcuts,
}: {
  children: ReactNode;
  onOpenShortcuts: () => void;
}) {
  const playerContainerRef = useRef<HTMLDivElement>(null);
  const nextFetchingRef = useRef(false);
  const loadedVideoIdRef = useRef<string | null>(null);
  const playStartTimeRef = useRef<number>(0);
  const reportedTrackRef = useRef<{ id: string; seconds: number; duration: number } | null>(
    null
  );
  const bgNoticeShownRef = useRef(false);

  const queue = usePlayerStore((s) => s.queue);
  const currentIndex = usePlayerStore((s) => s.currentIndex);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const volume = usePlayerStore((s) => s.volume);
  const muted = usePlayerStore((s) => s.muted);
  const repeat = usePlayerStore((s) => s.repeat);
  const autoContinue = usePlayerStore((s) => s.autoContinue);
  const sessionMood = usePlayerStore((s) => s.sessionMood);
  const playedIds = usePlayerStore((s) => s.playedIds);
  const previousTrackId = usePlayerStore((s) => s.previousTrackId);

  const currentTrack: Track | undefined =
    currentIndex >= 0 && currentIndex < queue.length ? queue[currentIndex] : undefined;

  const reportPlayEvent = useCallback(
    (
      track: Track,
      listenedSec: number,
      durationSec: number,
      completed: boolean,
      prevId?: string | null
    ) => {
      const dur = durationSec || track.durationSec || 1;
      const pct = Math.min(100, Math.round((listenedSec / dur) * 100));
      const skipped = !completed && listenedSec < 20;
      const user = useAuthStore.getState().user;

      if (!user) {
        useGuestLibraryStore.getState().recordHistory(track, listenedSec, completed);
        return;
      }

      apiRequest('/api/history', {
        method: 'POST',
        body: {
          trackId: track.id,
          snapshot: trackToSnapshot(track),
          mood: usePlayerStore.getState().sessionMood ?? track.moodTags[0],
          listenedSec: Math.round(listenedSec),
          listenedPct: pct,
          completed,
          skipped,
          previousTrackId: prevId ?? undefined,
        },
      }).catch(() => {});
    },
    []
  );

  const yt = useYouTubePlayer({
    containerRef: playerContainerRef,
    onEnded: () => {
      if (currentTrack) {
        reportPlayEvent(
          currentTrack,
          currentTrack.durationSec || 180,
          currentTrack.durationSec || 180,
          true,
          previousTrackId
        );
        reportedTrackRef.current = null;
      }
      if (repeat === 'one' && currentTrack) {
        yt.seekTo(0);
        yt.play();
        return;
      }
      usePlayerStore.getState().next();
    },
    onStatePlayingChange: (playing) => {
      usePlayerStore.getState().setPlaying(playing);
    },
    onError: (code) => {
      if (!currentTrack) return;
      // 2=invalid param, 5=HTML5 error, 100=not found, 101/150=embed restricted
      if ([2, 5, 100, 101, 150].includes(code)) {
        apiRequest(`/api/tracks/${currentTrack.id}/unplayable`, { method: 'POST' }).catch(
          () => {}
        );
      }
      toast.error(`Skipped "${currentTrack.cleanTitle || currentTrack.title}" (unavailable on YouTube embed)`);
      usePlayerStore.getState().next();
    },
    onProgress: (cur, dur) => {
      usePlayerStore.getState().setProgress(cur, dur);
      if (reportedTrackRef.current) {
        reportedTrackRef.current.seconds = cur;
        if (dur > 0) reportedTrackRef.current.duration = dur;
      }
    },
  });

  // Flush previous track play/skip when switching tracks
  useEffect(() => {
    const prev = reportedTrackRef.current;
    if (prev && currentTrack && prev.id !== currentTrack.id) {
      const prevTrack = queue.find((t) => t.id === prev.id);
      const elapsed = Math.max(prev.seconds, (Date.now() - playStartTimeRef.current) / 1000);
      if (prevTrack && elapsed >= 2) {
        reportPlayEvent(prevTrack, elapsed, prev.duration, false, null);
      }
    }
    if (currentTrack) {
      playStartTimeRef.current = Date.now();
      reportedTrackRef.current = {
        id: currentTrack.id,
        seconds: 0,
        duration: currentTrack.durationSec,
      };
    } else {
      reportedTrackRef.current = null;
    }
  }, [currentTrack?.id]);

  // Sync loaded video & play/pause state with YT player
  useEffect(() => {
    if (!yt.ready || !currentTrack) return;
    if (loadedVideoIdRef.current !== currentTrack.id) {
      loadedVideoIdRef.current = currentTrack.id;
      const savedTime = usePlayerStore.getState().currentTime;
      yt.loadVideo(currentTrack.id, isPlaying, savedTime > 0 ? savedTime : 0);
    } else if (isPlaying) {
      yt.play();
    } else {
      yt.pause();
    }
  }, [yt.ready, currentTrack?.id, isPlaying]);

  // Sync volume & mute
  useEffect(() => {
    if (!yt.ready) return;
    yt.setVolume(volume);
    yt.setMuted(muted);
  }, [yt.ready, volume, muted]);

  // Auto-next v1/v2: when < 3 tracks remain, fetch /api/next
  useEffect(() => {
    if (!currentTrack || !autoContinue) return;
    const remaining = queue.length - 1 - currentIndex;
    if (remaining >= 2 || nextFetchingRef.current) return;

    nextFetchingRef.current = true;
    const exclude = Array.from(
      new Set([...playedIds, ...queue.map((t) => t.id)])
    ).slice(0, 50);

    const params = new URLSearchParams({
      currentId: currentTrack.id,
      limit: '10',
    });
    if (sessionMood) params.set('mood', sessionMood);
    if (exclude.length > 0) params.set('exclude', exclude.join(','));

    apiRequest<{ tracks: Track[]; degraded?: boolean }>(`/api/next?${params.toString()}`)
      .then((res) => {
        if (res.degraded) usePlayerStore.getState().setDegradedMode(true);
        if (res.tracks.length > 0) {
          usePlayerStore.getState().appendAutoTracks(res.tracks);
        }
      })
      .catch(() => {})
      .finally(() => {
        nextFetchingRef.current = false;
      });
  }, [currentIndex, queue.length, currentTrack?.id, autoContinue, sessionMood]);

  // Mobile background limitation notice (one-time)
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden && usePlayerStore.getState().isPlaying && !bgNoticeShownRef.current) {
        bgNoticeShownRef.current = true;
        toast(
          'Playback may pause when the screen locks (YouTube limitation). Keep the screen on or use YouTube Premium app for background play.',
          { duration: 6000 }
        );
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  const seekTo = useCallback(
    (seconds: number) => {
      yt.seekTo(seconds);
      usePlayerStore.getState().setCurrentTime(seconds);
    },
    [yt]
  );

  // Media Session API
  useEffect(() => {
    if (!('mediaSession' in navigator) || !currentTrack) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: currentTrack.cleanTitle || currentTrack.title,
      artist: currentTrack.artist,
      album: 'BeatBox',
      artwork: currentTrack.thumbnail
        ? [{ src: currentTrack.thumbnail, sizes: '480x360', type: 'image/jpeg' }]
        : [],
    });
    navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
    navigator.mediaSession.setActionHandler('play', () =>
      usePlayerStore.getState().setPlaying(true)
    );
    navigator.mediaSession.setActionHandler('pause', () =>
      usePlayerStore.getState().setPlaying(false)
    );
    navigator.mediaSession.setActionHandler('previoustrack', () =>
      usePlayerStore.getState().prev()
    );
    navigator.mediaSession.setActionHandler('nexttrack', () =>
      usePlayerStore.getState().next()
    );
  }, [currentTrack, isPlaying]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        usePlayerStore.getState().togglePlay();
      } else if (e.key === 'ArrowRight' && e.shiftKey) {
        e.preventDefault();
        usePlayerStore.getState().next();
      } else if (e.key === 'ArrowLeft' && e.shiftKey) {
        e.preventDefault();
        usePlayerStore.getState().prev();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        seekTo(usePlayerStore.getState().currentTime + 5);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        seekTo(Math.max(0, usePlayerStore.getState().currentTime - 5));
      } else if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        usePlayerStore.getState().toggleMute();
      } else if (e.key === '?') {
        e.preventDefault();
        onOpenShortcuts();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [seekTo, onOpenShortcuts]);

  const startMoodMode = useCallback(async (mood: MoodId) => {
    try {
      const res = await apiRequest<{ tracks: Track[]; degraded?: boolean }>(
        `/api/browse/${mood}?limit=15`
      );
      if (res.degraded) usePlayerStore.getState().setDegradedMode(true);
      if (res.tracks.length === 0) {
        toast.error(`No ${mood} tracks available right now`);
        return;
      }
      usePlayerStore.getState().playTracks(res.tracks, 0, mood);
      toast.success(`${mood.charAt(0).toUpperCase() + mood.slice(1)} Mode activated`);
    } catch {
      toast.error(`Failed to start ${mood} mode`);
    }
  }, []);

  return (
    <PlayerContext.Provider
      value={{
        playerContainerRef,
        seekTo,
        startMoodMode,
        openShortcutsModal: onOpenShortcuts,
      }}
    >
      {children}
    </PlayerContext.Provider>
  );
}
