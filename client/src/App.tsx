import type { Track } from '@beatbox/shared';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { lazy, Suspense, useEffect, useState } from 'react';
import toast, { Toaster } from 'react-hot-toast';
import { BrowserRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell';
import { ShortcutsModal } from './components/modals/ShortcutsModal';
import { PlayerProvider } from './components/player/PlayerProvider';
import { AddToPlaylistModal } from './components/ui/AddToPlaylistModal';
import { Button } from './components/ui/Button';
import { Modal } from './components/ui/Modal';
import { SkeletonCarousel } from './components/ui/Skeleton';
import { TrackContextMenu } from './components/ui/TrackContextMenu';
import { apiRequest } from './lib/api';
import { useAuthStore } from './stores/auth-store';
import { useGuestLibraryStore } from './stores/guest-library-store';

const HomePage = lazy(() => import('./pages/HomePage'));
const SearchPage = lazy(() => import('./pages/SearchPage'));
const MoodPage = lazy(() => import('./pages/MoodPage'));
const ArtistPage = lazy(() => import('./pages/ArtistPage'));
const LibraryPage = lazy(() => import('./pages/LibraryPage'));
const PlaylistPage = lazy(() => import('./pages/PlaylistPage'));
const LoginPage = lazy(() =>
  import('./pages/AuthPages').then((m) => ({ default: m.LoginPage }))
);
const RegisterPage = lazy(() =>
  import('./pages/AuthPages').then((m) => ({ default: m.RegisterPage }))
);
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function CreatePlaylistModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const user = useAuthStore((s) => s.user);
  const guestCreate = useGuestLibraryStore((s) => s.createPlaylist);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;

    if (!user) {
      const pl = guestCreate(trimmed);
      setName('');
      onClose();
      toast.success(`Created "${trimmed}"`);
      navigate(`/playlist/${pl.id}`);
      return;
    }

    setLoading(true);
    try {
      const res = await apiRequest<{ playlist: { id: string } }>('/api/playlists', {
        method: 'POST',
        body: { name: trimmed },
      });
      qc.invalidateQueries({ queryKey: ['playlists', user.id] });
      setName('');
      onClose();
      toast.success(`Created "${trimmed}"`);
      navigate(`/playlist/${res.playlist.id}`);
    } catch {
      toast.error('Could not create playlist');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Create Playlist">
      <form onSubmit={handleSubmit} className="space-y-4">
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="My Bollywood Mix"
          required
          maxLength={100}
          autoFocus
          className="w-full px-3.5 py-2.5 rounded-lg bg-card border border-border text-sm text-text-primary"
        />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={loading || !name.trim()}>
            {loading ? 'Creating...' : 'Create'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function AppContent() {
  const bootstrap = useAuthStore((s) => s.bootstrap);
  const [menuTrack, setMenuTrack] = useState<Track | null>(null);
  const [playlistTrack, setPlaylistTrack] = useState<Track | null>(null);
  const [createPlaylistOpen, setCreatePlaylistOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  useEffect(() => {
    bootstrap();
  }, [bootstrap]);

  return (
    <PlayerProvider onOpenShortcuts={() => setShortcutsOpen(true)}>
      <AppShell onCreatePlaylist={() => setCreatePlaylistOpen(true)}>
        <Suspense fallback={<SkeletonCarousel />}>
          <Routes>
            <Route path="/" element={<HomePage onOpenMenu={setMenuTrack} />} />
            <Route path="/search" element={<SearchPage onOpenMenu={setMenuTrack} />} />
            <Route path="/mood/:mood" element={<MoodPage onOpenMenu={setMenuTrack} />} />
            <Route path="/artist/:name" element={<ArtistPage onOpenMenu={setMenuTrack} />} />
            <Route
              path="/library"
              element={
                <LibraryPage
                  onOpenMenu={setMenuTrack}
                  onCreatePlaylist={() => setCreatePlaylistOpen(true)}
                />
              }
            />
            <Route path="/playlist/:id" element={<PlaylistPage onOpenMenu={setMenuTrack} />} />
            <Route
              path="/public/playlist/:id"
              element={<PlaylistPage onOpenMenu={setMenuTrack} isPublicRoute />}
            />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </Suspense>
      </AppShell>

      <TrackContextMenu
        track={menuTrack}
        onClose={() => setMenuTrack(null)}
        onAddToPlaylist={(t) => setPlaylistTrack(t)}
      />
      <AddToPlaylistModal
        track={playlistTrack}
        onClose={() => setPlaylistTrack(null)}
      />
      <CreatePlaylistModal
        open={createPlaylistOpen}
        onClose={() => setCreatePlaylistOpen(false)}
      />
      <ShortcutsModal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />
    </PlayerProvider>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AppContent />
        <Toaster
          position="bottom-center"
          toastOptions={{
            style: {
              background: '#1B1B24',
              color: '#F5F5F7',
              border: '1px solid #2A2A36',
              fontSize: '13px',
            },
          }}
        />
      </BrowserRouter>
    </QueryClientProvider>
  );
}
