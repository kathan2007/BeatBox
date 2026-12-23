import type { Track } from '@beatbox/shared';
import { useQueryClient } from '@tanstack/react-query';
import { ListPlus, Plus, Search } from 'lucide-react';
import { useState } from 'react';
import toast from 'react-hot-toast';
import { usePlaylists } from '../../hooks/use-library';
import { apiRequest } from '../../lib/api';
import { trackToSnapshot } from '../../lib/format';
import { useAuthStore } from '../../stores/auth-store';
import { useGuestLibraryStore } from '../../stores/guest-library-store';
import { Button } from './Button';
import { Modal } from './Modal';

interface AddToPlaylistModalProps {
  track: Track | null;
  onClose: () => void;
}

export function AddToPlaylistModal({ track, onClose }: AddToPlaylistModalProps) {
  const user = useAuthStore((s) => s.user);
  const { playlists } = usePlaylists();
  const guestCreate = useGuestLibraryStore((s) => s.createPlaylist);
  const guestAddTrack = useGuestLibraryStore((s) => s.addTrackToPlaylist);
  const queryClient = useQueryClient();

  const [filter, setFilter] = useState('');
  const [newName, setNewName] = useState('');
  const [creating, setCreating] = useState(false);

  if (!track) return null;
  const displayTitle = track.cleanTitle || track.title;

  const filtered = playlists.filter((p) =>
    p.name.toLowerCase().includes(filter.trim().toLowerCase())
  );

  const handleAddToExisting = async (playlistId: string, playlistName: string) => {
    if (!user) {
      guestAddTrack(playlistId, track);
      toast.success(`Added to "${playlistName}"`);
      onClose();
      return;
    }

    try {
      await apiRequest(`/api/playlists/${playlistId}/tracks`, {
        method: 'POST',
        body: { trackId: track.id, snapshot: trackToSnapshot(track) },
      });
      queryClient.invalidateQueries({ queryKey: ['playlists', user.id] });
      queryClient.invalidateQueries({ queryKey: ['playlist', playlistId] });
      toast.success(`Added to "${playlistName}"`);
      onClose();
    } catch {
      toast.error('Failed to add track to playlist');
    }
  };

  const handleCreateAndAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;

    if (!user) {
      const pl = guestCreate(trimmed);
      guestAddTrack(pl.id, track);
      toast.success(`Created "${trimmed}" and added track`);
      setNewName('');
      onClose();
      return;
    }

    setCreating(true);
    try {
      const created = await apiRequest<{ playlist: { id: string; name: string } }>(
        '/api/playlists',
        {
          method: 'POST',
          body: { name: trimmed },
        }
      );
      await apiRequest(`/api/playlists/${created.playlist.id}/tracks`, {
        method: 'POST',
        body: { trackId: track.id, snapshot: trackToSnapshot(track) },
      });
      queryClient.invalidateQueries({ queryKey: ['playlists', user.id] });
      toast.success(`Created "${trimmed}" and added track`);
      setNewName('');
      onClose();
    } catch {
      toast.error('Could not create playlist');
    } finally {
      setCreating(false);
    }
  };

  return (
    <Modal open={Boolean(track)} onClose={onClose} title="Add to Playlist">
      <div className="space-y-4">
        <div className="flex items-center gap-3 p-2.5 rounded-lg bg-card">
          <img
            src={track.thumbnail || '/icons/icon.svg'}
            alt={displayTitle}
            className="w-10 h-10 rounded object-cover"
          />
          <div className="min-w-0">
            <p className="text-sm font-medium text-text-primary truncate">{displayTitle}</p>
            <p className="text-xs text-text-secondary truncate">{track.artist}</p>
          </div>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-text-secondary absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter playlists..."
            className="w-full pl-9 pr-3 py-2 rounded-lg bg-card border border-border text-sm text-text-primary placeholder:text-text-secondary"
          />
        </div>

        <div className="max-h-48 overflow-y-auto space-y-1">
          {filtered.length === 0 ? (
            <p className="text-xs text-text-secondary py-3 text-center">
              No matching playlists yet.
            </p>
          ) : (
            filtered.map((pl) => (
              <button
                key={pl.id}
                type="button"
                onClick={() => handleAddToExisting(pl.id, pl.name)}
                className="w-full flex items-center justify-between px-3 py-2.5 rounded-lg hover:bg-card text-left transition-colors"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <ListPlus className="w-4 h-4 text-accent shrink-0" />
                  <span className="text-sm text-text-primary truncate">{pl.name}</span>
                </div>
                <span className="text-xs text-text-secondary shrink-0">
                  {pl.tracks.length} tracks
                </span>
              </button>
            ))
          )}
        </div>

        <form onSubmit={handleCreateAndAdd} className="pt-3 border-t border-border flex gap-2">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="New playlist name..."
            maxLength={100}
            className="flex-1 px-3 py-2 rounded-lg bg-card border border-border text-sm text-text-primary placeholder:text-text-secondary"
          />
          <Button type="submit" size="sm" disabled={creating || !newName.trim()}>
            <Plus className="w-4 h-4" />
            Create
          </Button>
        </form>
      </div>
    </Modal>
  );
}
