import { MOOD_THEMES, type MoodId, type Track, type TrackListResponse } from '@beatbox/shared';
import { useQuery } from '@tanstack/react-query';
import { Play, Shuffle } from 'lucide-react';
import { useParams } from 'react-router-dom';
import { Button } from '../components/ui/Button';
import { SkeletonRow } from '../components/ui/Skeleton';
import { EmptyState, ErrorState } from '../components/ui/States';
import { TrackRow } from '../components/ui/TrackRow';
import { apiRequest } from '../lib/api';
import { usePlayerStore } from '../stores/player-store';

export default function MoodPage({
  onOpenMenu,
}: {
  onOpenMenu: (track: Track) => void;
}) {
  const { mood = 'romantic' } = useParams<{ mood: string }>();
  const playTracks = usePlayerStore((s) => s.playTracks);
  const setDegradedMode = usePlayerStore((s) => s.setDegradedMode);

  const safeMood = (mood in MOOD_THEMES ? mood : 'romantic') as MoodId;
  const theme = MOOD_THEMES[safeMood];

  const query = useQuery({
    queryKey: ['browse-mood', safeMood],
    queryFn: async () => {
      const res = await apiRequest<TrackListResponse>(`/api/browse/${safeMood}?limit=30`);
      if (res.degraded) setDegradedMode(true);
      return res.tracks;
    },
  });

  const tracks = query.data ?? [];

  return (
    <div className="space-y-6">
      <div
        style={{
          background: `linear-gradient(135deg, ${theme.color} 0%, #15151C 100%)`,
        }}
        className="rounded-card p-6 sm:p-8 flex flex-wrap items-end justify-between gap-4"
      >
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-white/80">
            Mood Radio
          </p>
          <h1 className="text-3xl sm:text-5xl font-extrabold text-white mt-1">
            {theme.label}
          </h1>
        </div>
        {tracks.length > 0 && (
          <div className="flex items-center gap-2">
            <Button onClick={() => playTracks(tracks, 0, safeMood)}>
              <Play className="w-4 h-4 fill-current" />
              Play {theme.label}
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                const shuffled = [...tracks].sort(() => Math.random() - 0.5);
                playTracks(shuffled, 0, safeMood);
              }}
            >
              <Shuffle className="w-4 h-4" />
              Shuffle
            </Button>
          </div>
        )}
      </div>

      {query.isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 10 }).map((_, i) => (
            <SkeletonRow key={i} />
          ))}
        </div>
      ) : query.isError ? (
        <ErrorState onRetry={() => query.refetch()} />
      ) : tracks.length === 0 ? (
        <EmptyState title={`No ${theme.label} tracks yet`} />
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
