import type { Track } from '@beatbox/shared';
import { Heart, History, ListMusic, Play, Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Virtuoso } from 'react-virtuoso';
import { Button } from '../components/ui/Button';
import { Tabs } from '../components/ui/ChipTabs';
import { SkeletonRow } from '../components/ui/Skeleton';
import { EmptyState, ErrorState } from '../components/ui/States';
import { PlaylistCard } from '../components/ui/TrackCard';
import { TrackRow } from '../components/ui/TrackRow';
import { useHistory, useLikes, usePlaylists } from '../hooks/use-library';
import { snapshotToTrack } from '../lib/format';
import { usePlayerStore } from '../stores/player-store';

type LibraryTab = 'playlists' | 'likes' | 'history';

export default function LibraryPage({
  onOpenMenu,
  onCreatePlaylist,
}: {
  onOpenMenu: (track: Track) => void;
  onCreatePlaylist: () => void;
}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = (searchParams.get('tab') as LibraryTab) || 'playlists';
  const [tab, setTab] = useState<LibraryTab>(initialTab);

  useEffect(() => {
    const t = searchParams.get('tab') as LibraryTab | null;
    if (t && ['playlists', 'likes', 'history'].includes(t)) {
      setTab(t);
    }
  }, [searchParams]);

  const handleTabChange = (nextTab: LibraryTab) => {
    setTab(nextTab);
    setSearchParams({ tab: nextTab });
  };

  const { playlists, isLoading: plLoading, isError: plError, refetch: plRefetch } = usePlaylists();
  const { likes, isLoading: likesLoading, isError: likesError, refetch: likesRefetch } = useLikes();
  const { history, isLoading: histLoading, isError: histError, refetch: histRefetch } = useHistory();
  const playTracks = usePlayerStore((s) => s.playTracks);

  const likedTracks = likes.map((l) => snapshotToTrack(l.trackId, l.snapshot));
  const historyTracks = history.map((h) => snapshotToTrack(h.trackId, h.snapshot));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl sm:text-3xl font-extrabold">Your Library</h1>
        <Button size="sm" onClick={onCreatePlaylist}>
          <Plus className="w-4 h-4" />
          New Playlist
        </Button>
      </div>

      <Tabs
        tabs={[
          { id: 'playlists', label: `Playlists (${playlists.length})` },
          { id: 'likes', label: `Liked Songs (${likes.length})` },
          { id: 'history', label: 'Recently Played' },
        ]}
        active={tab}
        onChange={handleTabChange}
      />

      {tab === 'playlists' && (
        plLoading ? (
          <div className="space-y-2">
            {Array.from({ length: 4 }).map((_, i) => <SkeletonRow key={i} />)}
          </div>
        ) : plError ? (
          <ErrorState onRetry={() => plRefetch()} />
        ) : playlists.length === 0 ? (
          <EmptyState
            icon={<ListMusic className="w-6 h-6" />}
            title="No playlists yet"
            description="Create your first playlist to organize your favorite tracks."
            action={
              <Button size="sm" onClick={onCreatePlaylist}>
                <Plus className="w-4 h-4" />
                Create Playlist
              </Button>
            }
          />
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
            {playlists.map((pl) => (
              <PlaylistCard key={pl.id} playlist={pl} />
            ))}
          </div>
        )
      )}

      {tab === 'likes' && (
        likesLoading ? (
          <div className="space-y-2">
            {Array.from({ length: 6 }).map((_, i) => <SkeletonRow key={i} />)}
          </div>
        ) : likesError ? (
          <ErrorState onRetry={() => likesRefetch()} />
        ) : likedTracks.length === 0 ? (
          <EmptyState
            icon={<Heart className="w-6 h-6" />}
            title="No liked songs yet"
            description="Tap the heart icon on any track to save it here."
          />
        ) : (
          <div className="space-y-3">
            <Button size="sm" onClick={() => playTracks(likedTracks, 0)}>
              <Play className="w-4 h-4 fill-current" />
              Play All Liked
            </Button>
            <Virtuoso
              useWindowScroll
              data={likedTracks}
              itemContent={(idx, track) => (
                <TrackRow
                  track={track}
                  index={idx}
                  queueContext={likedTracks}
                  onOpenMenu={onOpenMenu}
                />
              )}
            />
          </div>
        )
      )}

      {tab === 'history' && (
        histLoading ? (
          <div className="space-y-2">
            {Array.from({ length: 6 }).map((_, i) => <SkeletonRow key={i} />)}
          </div>
        ) : histError ? (
          <ErrorState onRetry={() => histRefetch()} />
        ) : historyTracks.length === 0 ? (
          <EmptyState
            icon={<History className="w-6 h-6" />}
            title="No listening history yet"
            description="Tracks you listen to will appear here."
          />
        ) : (
          <Virtuoso
            useWindowScroll
            data={historyTracks}
            itemContent={(idx, track) => (
              <TrackRow
                track={track}
                index={idx}
                queueContext={historyTracks}
                onOpenMenu={onOpenMenu}
              />
            )}
          />
        )
      )}
    </div>
  );
}
