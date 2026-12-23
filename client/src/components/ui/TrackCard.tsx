import type { Playlist, Track } from '@beatbox/shared';
import { Heart, ListMusic, MoreHorizontal, Pause, Play } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useLikes, useToggleLike } from '../../hooks/use-library';
import { usePlayerStore } from '../../stores/player-store';
import { IconButton } from '../ui/IconButton';

interface TrackCardProps {
  track: Track;
  queueContext?: Track[];
  onOpenMenu?: (track: Track) => void;
}

export function TrackCard({ track, queueContext, onOpenMenu }: TrackCardProps) {
  const playTrack = usePlayerStore((s) => s.playTrack);
  const togglePlay = usePlayerStore((s) => s.togglePlay);
  const currentTrack = usePlayerStore((s) =>
    s.currentIndex >= 0 ? s.queue[s.currentIndex] : undefined
  );
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const { likedIds } = useLikes();
  const toggleLike = useToggleLike();

  const isCurrent = currentTrack?.id === track.id;
  const isLiked = likedIds.has(track.id);
  const displayTitle = track.cleanTitle || track.title;

  const handlePlay = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isCurrent) togglePlay();
    else playTrack(track, queueContext);
  };

  return (
    <div
      onClick={() => playTrack(track, queueContext)}
      onContextMenu={(e) => {
        if (onOpenMenu) {
          e.preventDefault();
          onOpenMenu(track);
        }
      }}
      className="group w-40 sm:w-44 shrink-0 rounded-card bg-card/80 hover:bg-card p-3 transition-all duration-200 ease-smooth hover:-translate-y-0.5 cursor-pointer border border-transparent hover:border-border/60"
    >
      <div className="relative aspect-square w-full rounded-lg overflow-hidden bg-elevated mb-3">
        <img
          src={track.thumbnail || '/icons/icon.svg'}
          alt={displayTitle}
          loading="lazy"
          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
        />
        <button
          type="button"
          aria-label={isCurrent && isPlaying ? `Pause ${displayTitle}` : `Play ${displayTitle}`}
          onClick={handlePlay}
          className={`absolute bottom-2 right-2 w-10 h-10 rounded-full bg-accent text-black flex items-center justify-center shadow-lg transition-all duration-200 ${
            isCurrent
              ? 'opacity-100 translate-y-0'
              : 'opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0'
          }`}
        >
          {isCurrent && isPlaying ? (
            <Pause className="w-5 h-5 fill-current" />
          ) : (
            <Play className="w-5 h-5 fill-current ml-0.5" />
          )}
        </button>
      </div>

      <div className="flex items-start justify-between gap-1">
        <div className="min-w-0">
          <p
            className={`text-sm font-semibold truncate ${
              isCurrent ? 'text-accent' : 'text-text-primary'
            }`}
          >
            {displayTitle}
          </p>
          <Link
            to={`/artist/${encodeURIComponent(track.artist)}`}
            onClick={(e) => e.stopPropagation()}
            className="text-xs text-text-secondary hover:underline truncate block mt-0.5"
          >
            {track.artist}
          </Link>
        </div>

        <div className="flex items-center shrink-0">
          <IconButton
            aria-label={isLiked ? `Unlike ${displayTitle}` : `Like ${displayTitle}`}
            active={isLiked}
            onClick={(e) => {
              e.stopPropagation();
              toggleLike(track, isLiked);
            }}
            className="p-1"
          >
            <Heart className={`w-4 h-4 ${isLiked ? 'fill-current' : ''}`} />
          </IconButton>
          {onOpenMenu && (
            <IconButton
              aria-label={`More options for ${displayTitle}`}
              onClick={(e) => {
                e.stopPropagation();
                onOpenMenu(track);
              }}
              className="p-1"
            >
              <MoreHorizontal className="w-4 h-4" />
            </IconButton>
          )}
        </div>
      </div>
    </div>
  );
}

export function PlaylistCard({ playlist }: { playlist: Playlist }) {
  const thumb = playlist.tracks[0]?.snapshot.thumbnail;
  return (
    <Link
      to={`/playlist/${playlist.id}`}
      className="group rounded-card bg-card/80 hover:bg-card p-3 transition-all duration-200 hover:-translate-y-0.5 border border-border/50"
    >
      <div className="aspect-square w-full rounded-lg overflow-hidden bg-elevated mb-3 flex items-center justify-center">
        {thumb ? (
          <img
            src={thumb}
            alt={playlist.name}
            loading="lazy"
            className="w-full h-full object-cover"
          />
        ) : (
          <ListMusic className="w-10 h-10 text-text-secondary" />
        )}
      </div>
      <p className="text-sm font-semibold text-text-primary truncate">{playlist.name}</p>
      <p className="text-xs text-text-secondary mt-0.5">
        {playlist.tracks.length} {playlist.tracks.length === 1 ? 'track' : 'tracks'}
      </p>
    </Link>
  );
}
