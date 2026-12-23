import { useQueryClient } from '@tanstack/react-query';
import { Upload } from 'lucide-react';
import { useState } from 'react';
import toast from 'react-hot-toast';
import { apiRequest } from '../../lib/api';
import { useAuthStore } from '../../stores/auth-store';
import { useGuestLibraryStore } from '../../stores/guest-library-store';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';

export function ImportGuestModal() {
  const user = useAuthStore((s) => s.user);
  const showImportPrompt = useAuthStore((s) => s.showImportPrompt);
  const setShowImportPrompt = useAuthStore((s) => s.setShowImportPrompt);
  const likes = useGuestLibraryStore((s) => s.likes);
  const playlists = useGuestLibraryStore((s) => s.playlists);
  const history = useGuestLibraryStore((s) => s.history);
  const clearGuestLibrary = useGuestLibraryStore((s) => s.clearGuestLibrary);
  const queryClient = useQueryClient();

  const [importing, setImporting] = useState(false);

  const open = Boolean(user && showImportPrompt && (likes.length > 0 || playlists.length > 0));
  if (!open) return null;

  const handleImport = async () => {
    setImporting(true);
    try {
      const res = await apiRequest<{
        importedLikes: number;
        importedPlaylists: number;
      }>('/api/library/import', {
        method: 'POST',
        body: {
          likes,
          playlists: playlists.map((p) => ({
            name: p.name,
            description: p.description,
            isPublic: p.isPublic,
            tracks: p.tracks,
          })),
          history,
        },
      });
      clearGuestLibrary();
      setShowImportPrompt(false);
      queryClient.invalidateQueries({ queryKey: ['likes', user?.id] });
      queryClient.invalidateQueries({ queryKey: ['playlists', user?.id] });
      toast.success(
        `Imported ${res.importedLikes} likes and ${res.importedPlaylists} playlists`
      );
    } catch {
      toast.error('Failed to import local library');
    } finally {
      setImporting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => setShowImportPrompt(false)}
      title="Import your local library?"
    >
      <p className="text-sm text-text-secondary mb-4">
        You have {likes.length} liked songs and {playlists.length} playlists saved on this device.
        Would you like to merge them into your account?
      </p>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={() => setShowImportPrompt(false)}>
          Skip
        </Button>
        <Button onClick={handleImport} disabled={importing}>
          <Upload className="w-4 h-4" />
          {importing ? 'Importing...' : 'Import my local library'}
        </Button>
      </div>
    </Modal>
  );
}
