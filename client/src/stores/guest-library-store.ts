import type { Track, TrackSnapshot } from '@beatbox/shared';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { trackToSnapshot } from '../lib/format';

export interface GuestPlaylist {
  id: string;
  name: string;
  description?: string;
  isPublic: boolean;
  tracks: Array<{ trackId: string; addedAt: string; snapshot: TrackSnapshot }>;
  createdAt: string;
  updatedAt: string;
}

export interface GuestLike {
  trackId: string;
  snapshot: TrackSnapshot;
  likedAt: string;
}

export interface GuestHistoryItem {
  id: string;
  trackId: string;
  snapshot: TrackSnapshot;
  playedAt: string;
  listenedSeconds: number;
  completed: boolean;
}

interface GuestLibraryState {
  likes: GuestLike[];
  playlists: GuestPlaylist[];
  history: GuestHistoryItem[];
  recentSearches: string[];
  toggleLike: (track: Track) => boolean;
  isLiked: (trackId: string) => boolean;
  createPlaylist: (name: string, description?: string) => GuestPlaylist;
  updatePlaylist: (id: string, patch: { name?: string; description?: string }) => void;
  deletePlaylist: (id: string) => void;
  addTrackToPlaylist: (playlistId: string, track: Track) => void;
  removeTrackFromPlaylist: (playlistId: string, trackId: string) => void;
  reorderPlaylist: (playlistId: string, trackIds: string[]) => void;
  recordHistory: (track: Track, listenedSeconds: number, completed: boolean) => void;
  addRecentSearch: (query: string) => void;
  clearRecentSearches: () => void;
  hasGuestData: () => boolean;
  clearGuestLibrary: () => void;
}

export const useGuestLibraryStore = create<GuestLibraryState>()(
  persist(
    (set, get) => ({
      likes: [],
      playlists: [],
      history: [],
      recentSearches: [],

      toggleLike: (track) => {
        const exists = get().likes.some((l) => l.trackId === track.id);
        if (exists) {
          set((s) => ({ likes: s.likes.filter((l) => l.trackId !== track.id) }));
          return false;
        }
        set((s) => ({
          likes: [
            {
              trackId: track.id,
              snapshot: trackToSnapshot(track),
              likedAt: new Date().toISOString(),
            },
            ...s.likes,
          ],
        }));
        return true;
      },

      isLiked: (trackId) => get().likes.some((l) => l.trackId === trackId),

      createPlaylist: (name, description) => {
        const now = new Date().toISOString();
        const pl: GuestPlaylist = {
          id: `guest-pl-${Date.now()}`,
          name,
          description,
          isPublic: false,
          tracks: [],
          createdAt: now,
          updatedAt: now,
        };
        set((s) => ({ playlists: [pl, ...s.playlists] }));
        return pl;
      },

      updatePlaylist: (id, patch) => {
        set((s) => ({
          playlists: s.playlists.map((p) =>
            p.id === id
              ? { ...p, ...patch, updatedAt: new Date().toISOString() }
              : p
          ),
        }));
      },

      deletePlaylist: (id) => {
        set((s) => ({ playlists: s.playlists.filter((p) => p.id !== id) }));
      },

      addTrackToPlaylist: (playlistId, track) => {
        set((s) => ({
          playlists: s.playlists.map((p) => {
            if (p.id !== playlistId) return p;
            if (p.tracks.some((t) => t.trackId === track.id)) return p;
            return {
              ...p,
              updatedAt: new Date().toISOString(),
              tracks: [
                ...p.tracks,
                {
                  trackId: track.id,
                  addedAt: new Date().toISOString(),
                  snapshot: trackToSnapshot(track),
                },
              ],
            };
          }),
        }));
      },

      removeTrackFromPlaylist: (playlistId, trackId) => {
        set((s) => ({
          playlists: s.playlists.map((p) =>
            p.id === playlistId
              ? {
                  ...p,
                  updatedAt: new Date().toISOString(),
                  tracks: p.tracks.filter((t) => t.trackId !== trackId),
                }
              : p
          ),
        }));
      },

      reorderPlaylist: (playlistId, trackIds) => {
        set((s) => ({
          playlists: s.playlists.map((p) => {
            if (p.id !== playlistId) return p;
            const byId = new Map(p.tracks.map((t) => [t.trackId, t]));
            const reordered = trackIds
              .map((id) => byId.get(id))
              .filter((t): t is NonNullable<typeof t> => Boolean(t));
            return {
              ...p,
              updatedAt: new Date().toISOString(),
              tracks: reordered,
            };
          }),
        }));
      },

      recordHistory: (track, listenedSeconds, completed) => {
        const entry: GuestHistoryItem = {
          id: `guest-hist-${Date.now()}`,
          trackId: track.id,
          snapshot: trackToSnapshot(track),
          playedAt: new Date().toISOString(),
          listenedSeconds,
          completed,
        };
        set((s) => ({
          history: [entry, ...s.history].slice(0, 100),
        }));
      },

      addRecentSearch: (query) => {
        const trimmed = query.trim();
        if (!trimmed) return;
        set((s) => ({
          recentSearches: [
            trimmed,
            ...s.recentSearches.filter((q) => q.toLowerCase() !== trimmed.toLowerCase()),
          ].slice(0, 8),
        }));
      },

      clearRecentSearches: () => set({ recentSearches: [] }),

      hasGuestData: () => {
        const s = get();
        return s.likes.length > 0 || s.playlists.length > 0;
      },

      clearGuestLibrary: () => set({ likes: [], playlists: [], history: [] }),
    }),
    {
      name: 'beatbox-guest-library',
    }
  )
);
