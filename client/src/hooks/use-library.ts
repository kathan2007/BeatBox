import type {
  HistoryEntry,
  LikedTrack,
  Playlist,
  Track,
} from '@beatbox/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { apiRequest } from '../lib/api';
import { trackToSnapshot } from '../lib/format';
import { useAuthStore } from '../stores/auth-store';
import { useGuestLibraryStore } from '../stores/guest-library-store';

export function useLikes() {
  const user = useAuthStore((s) => s.user);
  const guestLikes = useGuestLibraryStore((s) => s.likes);

  const query = useQuery({
    queryKey: ['likes', user?.id],
    queryFn: async () => {
      const res = await apiRequest<{ likes: LikedTrack[] }>('/api/likes?limit=100');
      return res.likes;
    },
    enabled: Boolean(user),
  });

  const likes: LikedTrack[] = user ? query.data ?? [] : guestLikes;
  const likedIds = new Set(likes.map((l) => l.trackId));

  return {
    likes,
    likedIds,
    isLoading: user ? query.isLoading : false,
    isError: user ? query.isError : false,
    refetch: query.refetch,
  };
}

export function useToggleLike() {
  const user = useAuthStore((s) => s.user);
  const guestToggle = useGuestLibraryStore((s) => s.toggleLike);
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: async ({ track, currentlyLiked }: { track: Track; currentlyLiked: boolean }) => {
      if (currentlyLiked) {
        await apiRequest(`/api/likes/${track.id}`, { method: 'DELETE' });
      } else {
        await apiRequest(`/api/likes/${track.id}`, {
          method: 'PUT',
          body: { snapshot: trackToSnapshot(track) },
        });
      }
    },
    onMutate: async ({ track, currentlyLiked }) => {
      const key = ['likes', user?.id];
      await queryClient.cancelQueries({ queryKey: key });
      const prev = queryClient.getQueryData<LikedTrack[]>(key);
      queryClient.setQueryData<LikedTrack[]>(key, (old = []) => {
        if (currentlyLiked) {
          return old.filter((l) => l.trackId !== track.id);
        }
        return [
          {
            trackId: track.id,
            snapshot: trackToSnapshot(track),
            likedAt: new Date().toISOString(),
          },
          ...old,
        ];
      });
      return { prev, key };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx) {
        queryClient.setQueryData(ctx.key, ctx.prev);
      }
      toast.error('Could not update like. Reverted.');
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['likes', user?.id] });
    },
  });

  return (track: Track, currentlyLiked: boolean) => {
    if (!user) {
      const nowLiked = guestToggle(track);
      toast.success(nowLiked ? 'Added to Liked Songs' : 'Removed from Liked Songs');
      return;
    }
    mutation.mutate({ track, currentlyLiked });
  };
}

export function usePlaylists() {
  const user = useAuthStore((s) => s.user);
  const guestPlaylists = useGuestLibraryStore((s) => s.playlists);

  const query = useQuery({
    queryKey: ['playlists', user?.id],
    queryFn: async () => {
      const res = await apiRequest<{ playlists: Playlist[] }>('/api/playlists?limit=100');
      return res.playlists;
    },
    enabled: Boolean(user),
  });

  const playlists: Playlist[] = user
    ? query.data ?? []
    : guestPlaylists.map((p) => ({ ...p, userId: 'guest' }));

  return {
    playlists,
    isLoading: user ? query.isLoading : false,
    isError: user ? query.isError : false,
    refetch: query.refetch,
  };
}

export function useHistory() {
  const user = useAuthStore((s) => s.user);
  const guestHistory = useGuestLibraryStore((s) => s.history);

  const query = useQuery({
    queryKey: ['history', user?.id],
    queryFn: async () => {
      const res = await apiRequest<{ history: HistoryEntry[] }>('/api/history?limit=50');
      return res.history;
    },
    enabled: Boolean(user),
  });

  return {
    history: user ? query.data ?? [] : guestHistory,
    isLoading: user ? query.isLoading : false,
    isError: user ? query.isError : false,
    refetch: query.refetch,
  };
}
