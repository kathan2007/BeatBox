import {
  closestCenter,
  DndContext,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { Playlist, Track } from '@beatbox/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Globe,
  GripVertical,
  Lock,
  Pencil,
  Play,
  Share2,
  Shuffle,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import toast from 'react-hot-toast';
import { useNavigate, useParams } from 'react-router-dom';
import { Button } from '../components/ui/Button';
import { Modal } from '../components/ui/Modal';
import { SkeletonRow } from '../components/ui/Skeleton';
import { EmptyState, ErrorState } from '../components/ui/States';
import { TrackRow } from '../components/ui/TrackRow';
import { apiRequest } from '../lib/api';
import { snapshotToTrack } from '../lib/format';
import { useAuthStore } from '../stores/auth-store';
import { useGuestLibraryStore } from '../stores/guest-library-store';
import { usePlayerStore } from '../stores/player-store';

function SortablePlaylistRow({
  track,
  index,
  queueContext,
  canEdit,
  onOpenMenu,
  onRemove,
}: {
  track: Track;
  index: number;
  queueContext: Track[];
  canEdit: boolean;
  onOpenMenu: (track: Track) => void;
  onRemove?: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({
    id: track.id,
    disabled: !canEdit,
  });

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className="flex items-center gap-1"
    >
      {canEdit && (
        <button
          type="button"
          aria-label={`Reorder ${track.title}`}
          className="p-1.5 text-text-secondary hover:text-text-primary cursor-grab active:cursor-grabbing"
          {...attributes}
          {...listeners}
        >
          <GripVertical className="w-4 h-4" />
        </button>
      )}
      <div className="flex-1 min-w-0">
        <TrackRow
          track={track}
          index={index}
          queueContext={queueContext}
          onOpenMenu={onOpenMenu}
          onRemove={onRemove}
        />
      </div>
    </div>
  );
}

export default function PlaylistPage({
  onOpenMenu,
  isPublicRoute = false,
}: {
  onOpenMenu: (track: Track) => void;
  isPublicRoute?: boolean;
}) {
  const { id = '' } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();
  const playTracks = usePlayerStore((s) => s.playTracks);

  const guestPlaylists = useGuestLibraryStore((s) => s.playlists);
  const guestUpdate = useGuestLibraryStore((s) => s.updatePlaylist);
  const guestDelete = useGuestLibraryStore((s) => s.deletePlaylist);
  const guestRemoveTrack = useGuestLibraryStore((s) => s.removeTrackFromPlaylist);
  const guestReorder = useGuestLibraryStore((s) => s.reorderPlaylist);

  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } })
  );

  const query = useQuery({
    queryKey: ['playlist', id, isPublicRoute],
    queryFn: async () => {
      const endpoint = isPublicRoute ? `/api/public/playlists/${id}` : `/api/playlists/${id}`;
      const res = await apiRequest<{ playlist: Playlist }>(endpoint);
      return res.playlist;
    },
    enabled: Boolean(user || isPublicRoute) && Boolean(id),
  });

  const guestMatch = !user && !isPublicRoute ? guestPlaylists.find((p) => p.id === id) : undefined;
  const playlist: Playlist | undefined = user || isPublicRoute
    ? query.data
    : guestMatch
    ? { ...guestMatch, userId: 'guest' }
    : undefined;

  const canEdit = Boolean(!isPublicRoute && (user ? playlist?.userId === user.id : guestMatch));

  const reorderMutation = useMutation({
    mutationFn: async (trackIds: string[]) => {
      await apiRequest(`/api/playlists/${id}/order`, {
        method: 'PUT',
        body: { trackIds },
      });
    },
    onMutate: async (trackIds) => {
      const key = ['playlist', id, isPublicRoute];
      await queryClient.cancelQueries({ queryKey: key });
      const prev = queryClient.getQueryData<Playlist>(key);
      if (prev) {
        const byId = new Map(prev.tracks.map((t) => [t.trackId, t]));
        const reordered = trackIds
          .map((tid) => byId.get(tid))
          .filter((t): t is NonNullable<typeof t> => Boolean(t));
        queryClient.setQueryData<Playlist>(key, { ...prev, tracks: reordered });
      }
      return { prev, key };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(ctx.key, ctx.prev);
      toast.error('Failed to save playlist order. Reverted.');
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['playlist', id, isPublicRoute] });
    },
  });

  if ((user || isPublicRoute) && query.isLoading) {
    return (
      <div className="space-y-4">
        <div className="h-36 rounded-card bg-elevated animate-pulse" />
        {Array.from({ length: 5 }).map((_, i) => <SkeletonRow key={i} />)}
      </div>
    );
  }

  if (((user || isPublicRoute) && query.isError) || !playlist) {
    return <ErrorState message="Playlist not found." onRetry={() => query.refetch()} />;
  }

  const tracks = playlist.tracks.map((t) => snapshotToTrack(t.trackId, t.snapshot));

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIdx = tracks.findIndex((t) => t.id === active.id);
    const newIdx = tracks.findIndex((t) => t.id === over.id);
    if (oldIdx < 0 || newIdx < 0) return;

    const newOrder = arrayMove(tracks, oldIdx, newIdx).map((t) => t.id);
    if (!user) {
      guestReorder(playlist.id, newOrder);
    } else {
      reorderMutation.mutate(newOrder);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editName.trim()) return;
    if (!user) {
      guestUpdate(playlist.id, { name: editName.trim(), description: editDesc.trim() });
      setEditOpen(false);
      toast.success('Playlist updated');
      return;
    }
    try {
      await apiRequest(`/api/playlists/${playlist.id}`, {
        method: 'PATCH',
        body: { name: editName.trim(), description: editDesc.trim() },
      });
      queryClient.invalidateQueries({ queryKey: ['playlist', id, isPublicRoute] });
      queryClient.invalidateQueries({ queryKey: ['playlists', user.id] });
      setEditOpen(false);
      toast.success('Playlist updated');
    } catch {
      toast.error('Could not update playlist');
    }
  };

  const handleTogglePublic = async () => {
    if (!user) return;
    try {
      await apiRequest(`/api/playlists/${playlist.id}`, {
        method: 'PATCH',
        body: { isPublic: !playlist.isPublic },
      });
      queryClient.invalidateQueries({ queryKey: ['playlist', id, isPublicRoute] });
      toast.success(!playlist.isPublic ? 'Playlist is now public' : 'Playlist is now private');
    } catch {
      toast.error('Could not update visibility');
    }
  };

  const handleShare = () => {
    const url = `${window.location.origin}/public/playlist/${playlist.id}`;
    navigator.clipboard.writeText(url).then(
      () => toast.success('Shareable link copied to clipboard'),
      () => toast.error('Could not copy link')
    );
  };

  const handleRemoveTrack = async (trackId: string) => {
    if (!user) {
      guestRemoveTrack(playlist.id, trackId);
      toast.success('Removed from playlist');
      return;
    }
    try {
      await apiRequest(`/api/playlists/${playlist.id}/tracks/${trackId}`, {
        method: 'DELETE',
      });
      queryClient.invalidateQueries({ queryKey: ['playlist', id, isPublicRoute] });
      toast.success('Removed from playlist');
    } catch {
      toast.error('Failed to remove track');
    }
  };

  const handleDelete = async () => {
    if (!user) {
      guestDelete(playlist.id);
      navigate('/library');
      toast.success('Playlist deleted');
      return;
    }
    try {
      await apiRequest(`/api/playlists/${playlist.id}`, { method: 'DELETE' });
      queryClient.invalidateQueries({ queryKey: ['playlists', user.id] });
      navigate('/library');
      toast.success('Playlist deleted');
    } catch {
      toast.error('Failed to delete playlist');
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-card bg-gradient-to-b from-card to-elevated border border-border p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-text-secondary flex items-center gap-1.5">
              {playlist.isPublic ? <Globe className="w-3.5 h-3.5 text-accent" /> : <Lock className="w-3.5 h-3.5" />}
              {playlist.isPublic ? 'Public Playlist' : 'Private Playlist'}
            </p>
            <h1 className="text-3xl sm:text-4xl font-extrabold mt-1">{playlist.name}</h1>
            {playlist.description && (
              <p className="text-sm text-text-secondary mt-1.5">{playlist.description}</p>
            )}
            <p className="text-xs text-text-secondary mt-2">{tracks.length} tracks</p>
          </div>

          {canEdit && (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setEditName(playlist.name);
                  setEditDesc(playlist.description ?? '');
                  setEditOpen(true);
                }}
              >
                <Pencil className="w-3.5 h-3.5" />
                Edit
              </Button>
              {user && (
                <>
                  <Button variant="secondary" size="sm" onClick={handleTogglePublic}>
                    {playlist.isPublic ? 'Make Private' : 'Make Public'}
                  </Button>
                  {playlist.isPublic && (
                    <Button variant="secondary" size="sm" onClick={handleShare}>
                      <Share2 className="w-3.5 h-3.5" />
                      Copy Link
                    </Button>
                  )}
                </>
              )}
              <Button variant="danger" size="sm" onClick={() => setDeleteOpen(true)}>
                <Trash2 className="w-3.5 h-3.5" />
                Delete
              </Button>
            </div>
          )}
        </div>

        {tracks.length > 0 && (
          <div className="flex items-center gap-2 mt-5">
            <Button onClick={() => playTracks(tracks, 0)}>
              <Play className="w-4 h-4 fill-current" />
              Play
            </Button>
            <Button
              variant="secondary"
              onClick={() => playTracks([...tracks].sort(() => Math.random() - 0.5), 0)}
            >
              <Shuffle className="w-4 h-4" />
              Shuffle
            </Button>
          </div>
        )}
      </div>

      {tracks.length === 0 ? (
        <EmptyState
          title="This playlist is empty"
          description="Search for songs and use the menu to add them here."
        />
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext items={tracks.map((t) => t.id)} strategy={verticalListSortingStrategy}>
            <div className="space-y-1">
              {tracks.map((track, idx) => (
                <SortablePlaylistRow
                  key={track.id}
                  track={track}
                  index={idx}
                  queueContext={tracks}
                  canEdit={canEdit}
                  onOpenMenu={onOpenMenu}
                  onRemove={canEdit ? () => handleRemoveTrack(track.id) : undefined}
                />
              ))}
            </div>
          </SortableContext>
        </DndContext>
      )}

      <Modal open={editOpen} onClose={() => setEditOpen(false)} title="Edit Playlist">
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-text-secondary mb-1">Name</label>
            <input
              type="text"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              required
              maxLength={100}
              className="w-full px-3 py-2 rounded-lg bg-card border border-border text-sm text-text-primary"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-text-secondary mb-1">Description</label>
            <textarea
              value={editDesc}
              onChange={(e) => setEditDesc(e.target.value)}
              maxLength={300}
              rows={3}
              className="w-full px-3 py-2 rounded-lg bg-card border border-border text-sm text-text-primary"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setEditOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Save</Button>
          </div>
        </form>
      </Modal>

      <Modal open={deleteOpen} onClose={() => setDeleteOpen(false)} title="Delete Playlist?">
        <p className="text-sm text-text-secondary mb-4">
          Are you sure you want to delete "{playlist.name}"? This cannot be undone.
        </p>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setDeleteOpen(false)}>Cancel</Button>
          <Button variant="danger" onClick={handleDelete}>Delete</Button>
        </div>
      </Modal>
    </div>
  );
}
