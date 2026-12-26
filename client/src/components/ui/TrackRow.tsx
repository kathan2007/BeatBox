import { MOOD_THEMES, type MoodId, type Track } from '@beatbox/shared';
import { ExternalLink, Heart, MoreHorizontal, Pause, Play, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useLikes, useToggleLike } from '../../hooks/use-library';
import { formatDuration } from '../../lib/format';
import { usePlayerStore } from '../../stores/player-store';
import { IconButton } from './IconButton';

interface TrackRowProps {
  track: Track;
  index?: number;
  queueContext?: Track[];
  resetMoodOnPlay?: boolean;
  onOpenMenu?: (track: Track) => void;
  onRemove?: () => void;
}

export function TrackRow({
  track,
  index,
  queueContext,
  resetMoodOnPlay = false,
  onOpenMenu,
  onRemove,
}: TrackRowProps) {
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

  const explicitMood = resetMoodOnPlay
    ? (track.moodTags.find((m) => m in MOOD_THEMES) as MoodId | undefined)
    : undefined;

  return (
    <div
      onClick={() =>
        isCurrent ? togglePlay() : playTrack(track, queueContext, explicitMood)
      }
      onContextMenu={(e) => {
        if (onOpenMenu) {
          e.preventDefault();
          onOpenMenu(track);
        }
      }}
      className={`group flex items-center gap-3 px-3 py-2 rounded-lg cursor-pointer transition-colors ${
        isCurrent ? 'bg-card' : 'hover:bg-card/60'
      }`}
    >
      {index !== undefined && (
        <div className="w-6 text-center text-xs text-text-secondary shrink-0">
          <span className="group-hover:hidden">{index + 1}</span>
          <span className="hidden group-hover:inline-flex items-center justify-center text-text-primary">
            {isCurrent && isPlaying ? (
              <Pause className="w-3.5 h-3.5 fill-current" />
            ) : (
              <Play className="w-3.5 h-3.5 fill-current" />
            )}
          </span>
        </div>
      )}

      <img
        src={track.thumbnail || '/icons/icon.svg'}
        alt={displayTitle}
        loading="lazy"
        className="w-11 h-11 rounded object-cover bg-elevated shrink-0"
      />

      <div className="min-w-0 flex-1">
        <p
          className={`text-sm font-medium truncate ${
            isCurrent ? 'text-accent' : 'text-text-primary'
          }`}
        >
          {displayTitle}
        </p>
        <div className="flex items-center gap-1.5 text-xs text-text-secondary truncate">
          <Link
            to={`/artist/${encodeURIComponent(track.artist)}`}
            onClick={(e) => e.stopPropagation()}
            className="hover:underline truncate"
          >
            {track.artist}
          </Link>
          {track.isAuto && (
            <span className="px-1.5 py-0.5 rounded bg-accent/15 text-accent text-[10px] font-semibold">
              Auto
            </span>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        <a
          href={track.youtubeUrl}
          target="_blank"
          rel="noreferrer"
          onClick={(e) => e.stopPropagation()}
          aria-label={`Open ${displayTitle} on YouTube`}
          title="Open on YouTube"
          className="p-1.5 text-text-secondary hover:text-text-primary hidden sm:inline-flex"
        >
          <ExternalLink className="w-3.5 h-3.5" />
        </a>

        <IconButton
          aria-label={isLiked ? `Unlike ${displayTitle}` : `Like ${displayTitle}`}
          active={isLiked}
          onClick={(e) => {
            e.stopPropagation();
            toggleLike(track, isLiked);
          }}
        >
          <Heart className={`w-4 h-4 ${isLiked ? 'fill-current' : ''}`} />
        </IconButton>

        <span className="text-xs text-text-secondary w-10 text-right tabular-nums hidden sm:inline">
          {formatDuration(track.durationSec)}
        </span>

        {onRemove && (
          <IconButton
            aria-label={`Remove ${displayTitle}`}
            onClick={(e) => {
              e.stopPropagation();
              onRemove();
            }}
          >
            <Trash2 className="w-4 h-4 text-text-secondary hover:text-danger" />
          </IconButton>
        )}

        {onOpenMenu && (
          <IconButton
            aria-label={`More options for ${displayTitle}`}
            onClick={(e) => {
              e.stopPropagation();
              onOpenMenu(track);
            }}
          >
            <MoreHorizontal className="w-4 h-4" />
          </IconButton>
        )}
      </div>
    </div>
  );
}
