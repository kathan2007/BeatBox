import { MOOD_THEMES, type MoodId, type Track } from '@beatbox/shared';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type RepeatMode = 'off' | 'all' | 'one';

function extractPrimaryMood(track: Track): MoodId | null {
  for (const m of track.moodTags) {
    if (m in MOOD_THEMES) return m as MoodId;
  }
  return null;
}

interface PlayerState {
  queue: Track[];
  currentIndex: number;
  isPlaying: boolean;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  autoContinue: boolean;
  sessionMood: MoodId | null;
  moodStreak: { mood: MoodId | null; count: number };
  currentTime: number;
  duration: number;
  isFullPlayerOpen: boolean;
  isRightPanelOpen: boolean;
  playedIds: string[];
  previousTrackId: string | null;
  degradedMode: boolean;

  playTrack: (track: Track, queue?: Track[], explicitMood?: MoodId) => void;
  playTracks: (tracks: Track[], startIndex?: number, explicitMood?: MoodId) => void;
  addToQueue: (track: Track) => void;
  playNext: (track: Track) => void;
  removeFromQueue: (index: number) => void;
  clearQueue: () => void;
  reorderQueue: (fromIndex: number, toIndex: number) => void;
  appendAutoTracks: (tracks: Track[]) => void;
  setPlaying: (playing: boolean) => void;
  togglePlay: () => void;
  next: () => boolean;
  prev: () => void;
  setVolume: (volume: number) => void;
  toggleMute: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  setAutoContinue: (enabled: boolean) => void;
  setSessionMood: (mood: MoodId | null) => void;
  setProgress: (currentTime: number, duration: number) => void;
  setCurrentTime: (time: number) => void;
  setFullPlayerOpen: (open: boolean) => void;
  setRightPanelOpen: (open: boolean) => void;
  setDegradedMode: (degraded: boolean) => void;
}

function computeNextSessionMood(
  currentSessionMood: MoodId | null,
  streak: { mood: MoodId | null; count: number },
  track: Track,
  explicitMood?: MoodId
): { sessionMood: MoodId | null; moodStreak: { mood: MoodId | null; count: number } } {
  if (explicitMood) {
    return { sessionMood: explicitMood, moodStreak: { mood: explicitMood, count: 2 } };
  }
  const trackMood = extractPrimaryMood(track);
  if (!trackMood) {
    return { sessionMood: currentSessionMood, moodStreak: streak };
  }
  if (!currentSessionMood) {
    return { sessionMood: trackMood, moodStreak: { mood: trackMood, count: 1 } };
  }
  if (trackMood === currentSessionMood) {
    return { sessionMood: currentSessionMood, moodStreak: { mood: trackMood, count: 0 } };
  }
  // Hysteresis: shift only if user explicitly plays 2+ songs of another mood in a row
  const nextCount = streak.mood === trackMood ? streak.count + 1 : 1;
  if (nextCount >= 2) {
    return { sessionMood: trackMood, moodStreak: { mood: trackMood, count: 0 } };
  }
  return { sessionMood: currentSessionMood, moodStreak: { mood: trackMood, count: nextCount } };
}

export const usePlayerStore = create<PlayerState>()(
  persist(
    (set, get) => ({
      queue: [],
      currentIndex: -1,
      isPlaying: false,
      volume: 85,
      muted: false,
      shuffle: false,
      repeat: 'off',
      autoContinue: true,
      sessionMood: null,
      moodStreak: { mood: null, count: 0 },
      currentTime: 0,
      duration: 0,
      isFullPlayerOpen: false,
      isRightPanelOpen: true,
      playedIds: [],
      previousTrackId: null,
      degradedMode: false,

      playTrack: (track, newQueue, explicitMood) => {
        const state = get();
        const prevTrack =
          state.currentIndex >= 0 ? state.queue[state.currentIndex] : undefined;
        const moodUpdate = computeNextSessionMood(
          state.sessionMood,
          state.moodStreak,
          track,
          explicitMood
        );

        if (newQueue && newQueue.length > 0) {
          const idx = newQueue.findIndex((t) => t.id === track.id);
          set({
            queue: newQueue,
            currentIndex: idx >= 0 ? idx : 0,
            isPlaying: true,
            currentTime: 0,
            previousTrackId: prevTrack?.id ?? null,
            playedIds: [track.id, ...state.playedIds.filter((id) => id !== track.id)].slice(0, 60),
            ...moodUpdate,
          });
          return;
        }

        const existingIdx = state.queue.findIndex((t) => t.id === track.id);
        if (existingIdx >= 0) {
          set({
            currentIndex: existingIdx,
            isPlaying: true,
            currentTime: 0,
            previousTrackId: prevTrack?.id ?? null,
            playedIds: [track.id, ...state.playedIds.filter((id) => id !== track.id)].slice(0, 60),
            ...moodUpdate,
          });
        } else {
          set({
            queue: [track],
            currentIndex: 0,
            isPlaying: true,
            currentTime: 0,
            previousTrackId: prevTrack?.id ?? null,
            playedIds: [track.id, ...state.playedIds.filter((id) => id !== track.id)].slice(0, 60),
            ...moodUpdate,
          });
        }
      },

      playTracks: (tracks, startIndex = 0, explicitMood) => {
        if (tracks.length === 0) return;
        const state = get();
        const prevTrack =
          state.currentIndex >= 0 ? state.queue[state.currentIndex] : undefined;
        const safeIdx = Math.max(0, Math.min(startIndex, tracks.length - 1));
        const track = tracks[safeIdx];
        const moodUpdate = computeNextSessionMood(
          state.sessionMood,
          state.moodStreak,
          track,
          explicitMood
        );

        set({
          queue: tracks,
          currentIndex: safeIdx,
          isPlaying: true,
          currentTime: 0,
          previousTrackId: prevTrack?.id ?? null,
          playedIds: [track.id, ...state.playedIds.filter((id) => id !== track.id)].slice(0, 60),
          ...moodUpdate,
        });
      },

      addToQueue: (track) => {
        set((s) => {
          if (s.queue.length === 0) {
            return {
              queue: [track],
              currentIndex: 0,
              isPlaying: true,
              currentTime: 0,
              sessionMood: extractPrimaryMood(track),
            };
          }
          return { queue: [...s.queue, track] };
        });
      },

      playNext: (track) => {
        set((s) => {
          if (s.queue.length === 0 || s.currentIndex < 0) {
            return {
              queue: [track],
              currentIndex: 0,
              isPlaying: true,
              currentTime: 0,
              sessionMood: extractPrimaryMood(track),
            };
          }
          const nextQueue = [...s.queue];
          nextQueue.splice(s.currentIndex + 1, 0, track);
          return { queue: nextQueue };
        });
      },

      removeFromQueue: (index) => {
        set((s) => {
          if (index < 0 || index >= s.queue.length) return s;
          const nextQueue = s.queue.filter((_, i) => i !== index);
          let nextIdx = s.currentIndex;
          if (nextQueue.length === 0) {
            return { queue: [], currentIndex: -1, isPlaying: false, currentTime: 0 };
          }
          if (index < s.currentIndex) nextIdx -= 1;
          else if (index === s.currentIndex) nextIdx = Math.min(nextIdx, nextQueue.length - 1);
          return { queue: nextQueue, currentIndex: nextIdx };
        });
      },

      clearQueue: () =>
        set({
          queue: [],
          currentIndex: -1,
          isPlaying: false,
          currentTime: 0,
          duration: 0,
          sessionMood: null,
        }),

      reorderQueue: (fromIndex, toIndex) => {
        set((s) => {
          if (
            fromIndex < 0 ||
            toIndex < 0 ||
            fromIndex >= s.queue.length ||
            toIndex >= s.queue.length ||
            fromIndex === toIndex
          ) {
            return s;
          }
          const nextQueue = [...s.queue];
          const [moved] = nextQueue.splice(fromIndex, 1);
          nextQueue.splice(toIndex, 0, moved);

          let nextIdx = s.currentIndex;
          if (s.currentIndex === fromIndex) nextIdx = toIndex;
          else if (fromIndex < s.currentIndex && toIndex >= s.currentIndex) nextIdx -= 1;
          else if (fromIndex > s.currentIndex && toIndex <= s.currentIndex) nextIdx += 1;

          return { queue: nextQueue, currentIndex: nextIdx };
        });
      },

      appendAutoTracks: (tracks) => {
        set((s) => {
          const existingIds = new Set(s.queue.map((t) => t.id));
          const unique = tracks.filter((t) => !existingIds.has(t.id));
          if (unique.length === 0) return s;
          return { queue: [...s.queue, ...unique] };
        });
      },

      setPlaying: (playing) => set({ isPlaying: playing }),
      togglePlay: () => set((s) => ({ isPlaying: s.queue.length > 0 ? !s.isPlaying : false })),

      next: () => {
        const s = get();
        if (s.queue.length === 0) return false;
        const prevTrack = s.currentIndex >= 0 ? s.queue[s.currentIndex] : undefined;

        if (s.shuffle && s.queue.length > 1) {
          let rand = Math.floor(Math.random() * s.queue.length);
          if (rand === s.currentIndex) rand = (rand + 1) % s.queue.length;
          const track = s.queue[rand];
          set({
            currentIndex: rand,
            isPlaying: true,
            currentTime: 0,
            previousTrackId: prevTrack?.id ?? null,
            playedIds: [track.id, ...s.playedIds.filter((id) => id !== track.id)].slice(0, 60),
          });
          return true;
        }

        if (s.currentIndex + 1 < s.queue.length) {
          const nextIdx = s.currentIndex + 1;
          const track = s.queue[nextIdx];
          set({
            currentIndex: nextIdx,
            isPlaying: true,
            currentTime: 0,
            previousTrackId: prevTrack?.id ?? null,
            playedIds: [track.id, ...s.playedIds.filter((id) => id !== track.id)].slice(0, 60),
          });
          return true;
        }

        if (s.repeat === 'all') {
          const track = s.queue[0];
          set({
            currentIndex: 0,
            isPlaying: true,
            currentTime: 0,
            previousTrackId: prevTrack?.id ?? null,
            playedIds: [track.id, ...s.playedIds.filter((id) => id !== track.id)].slice(0, 60),
          });
          return true;
        }

        set({ isPlaying: false });
        return false;
      },

      prev: () => {
        const s = get();
        if (s.queue.length === 0) return;
        if (s.currentTime > 3) {
          set({ currentTime: 0 });
          return;
        }
        const prevIdx =
          s.currentIndex > 0
            ? s.currentIndex - 1
            : s.repeat === 'all'
            ? s.queue.length - 1
            : 0;
        set({ currentIndex: prevIdx, isPlaying: true, currentTime: 0 });
      },

      setVolume: (volume) => set({ volume: Math.max(0, Math.min(100, volume)), muted: false }),
      toggleMute: () => set((s) => ({ muted: !s.muted })),
      toggleShuffle: () => set((s) => ({ shuffle: !s.shuffle })),
      cycleRepeat: () =>
        set((s) => ({
          repeat: s.repeat === 'off' ? 'all' : s.repeat === 'all' ? 'one' : 'off',
        })),
      setAutoContinue: (autoContinue) => set({ autoContinue }),
      setSessionMood: (sessionMood) => set({ sessionMood }),
      setProgress: (currentTime, duration) => set({ currentTime, duration }),
      setCurrentTime: (currentTime) => set({ currentTime }),
      setFullPlayerOpen: (isFullPlayerOpen) => set({ isFullPlayerOpen }),
      setRightPanelOpen: (isRightPanelOpen) => set({ isRightPanelOpen }),
      setDegradedMode: (degradedMode) => set({ degradedMode }),
    }),
    {
      name: 'beatbox-yt-player',
      partialize: (state) => ({
        queue: state.queue,
        currentIndex: state.currentIndex,
        volume: state.volume,
        muted: state.muted,
        shuffle: state.shuffle,
        repeat: state.repeat,
        autoContinue: state.autoContinue,
        sessionMood: state.sessionMood,
        currentTime: state.currentTime,
        isRightPanelOpen: state.isRightPanelOpen,
        playedIds: state.playedIds,
      }),
      onRehydrateStorage: () => (state) => {
        if (state) {
          state.isPlaying = false;
        }
      },
    }
  )
);
