import type { Track } from '@beatbox/shared';
import { useQuery } from '@tanstack/react-query';
import { Play } from 'lucide-react';
import { useParams } from 'react-router-dom';
import { Button } from '../components/ui/Button';
import { SkeletonRow } from '../components/ui/Skeleton';
import { EmptyState, ErrorState } from '../components/ui/States';
import { TrackRow } from '../components/ui/TrackRow';
import { apiRequest } from '../lib/api';
import { usePlayerStore } from '../stores/player-store';

export default function ArtistPage({
  onOpenMenu,
}: {
  onOpenMenu: (track: Track) => void;
}) {
  const { name = '' } = useParams<{ name: string }>();
  const playTracks = usePlayerStore((s) => s.playTracks);
  const artistName = decodeURIComponent(name);

  const query = useQuery({
    queryKey: ['artist', artistName],
    queryFn: () =>
      apiRequest<{ artist: string; tracks: Track[] }>(
        `/api/artist/${encodeURIComponent(artistName)}`
      ),
    enabled: Boolean(artistName),
  });

  if (query.isLoading) {
    return (
      <div className="space-y-4">
        <div className="h-40 rounded-card bg-elevated animate-pulse" />
        {Array.from({ length: 6 }).map((_, i) => (
          <SkeletonRow key={i} />
        ))}
      </div>
    );
  }

  if (query.isError || !query.data) {
    return <ErrorState message="Could not load artist." onRetry={() => query.refetch()} />;
  }

  const tracks = query.data.tracks;
  const heroThumb = tracks[0]?.thumbnail;

  return (
    <div className="space-y-6">
      <div className="rounded-card bg-gradient-to-b from-card to-elevated border border-border p-6 flex flex-wrap items-center gap-5">
        <img
          src={heroThumb || '/icons/icon.svg'}
          alt={artistName}
          className="w-28 h-28 sm:w-36 sm:h-36 rounded-full object-cover shadow-xl bg-card"
        />
        <div className="flex-1 min-w-0">
          <p className="text-xs font-semibold uppercase tracking-widest text-text-secondary">
            Artist
          </p>
          <h1 className="text-3xl sm:text-5xl font-extrabold text-text-primary mt-1 truncate">
            {artistName}
          </h1>
          {tracks.length > 0 && (
            <Button className="mt-4" onClick={() => playTracks(tracks, 0)}>
              <Play className="w-4 h-4 fill-current" />
              Play Popular
            </Button>
          )}
        </div>
      </div>

      {tracks.length === 0 ? (
        <EmptyState title="No saved tracks for this artist yet" />
      ) : (
        <div className="space-y-1">
          {tracks.map((track, idx) => (
            <TrackRow
              key={track.id}
              track={track}
              index={idx}
              queueContext={tracks}
              onOpenMenu={onOpenMenu}
            />
          ))}
        </div>
      )}
    </div>
  );
}
