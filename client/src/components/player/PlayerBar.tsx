import { MOOD_THEMES } from '@beatbox/shared';
import {
  ExternalLink,
  Flame,
  Heart,
  Info,
  ListMusic,
  Maximize2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useLikes, useToggleLike } from '../../hooks/use-library';
import { formatDuration } from '../../lib/format';
import { useAuthStore } from '../../stores/auth-store';
import { usePlayerStore } from '../../stores/player-store';
import { IconButton } from '../ui/IconButton';
import { Slider } from '../ui/Slider';
import { usePlayerActions } from './PlayerProvider';

export function PlayerBar() {
  const { seekTo, startMoodMode } = usePlayerActions();
  const user = useAuthStore((s) => s.user);
  const queue = usePlayerStore((s) => s.queue);
  const currentIndex = usePlayerStore((s) => s.currentIndex);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const volume = usePlayerStore((s) => s.volume);
  const muted = usePlayerStore((s) => s.muted);
  const shuffle = usePlayerStore((s) => s.shuffle);
  const repeat = usePlayerStore((s) => s.repeat);
  const sessionMood = usePlayerStore((s) => s.sessionMood);
  const currentTime = usePlayerStore((s) => s.currentTime);
  const duration = usePlayerStore((s) => s.duration);
  const isRightPanelOpen = usePlayerStore((s) => s.isRightPanelOpen);

  const togglePlay = usePlayerStore((s) => s.togglePlay);
  const next = usePlayerStore((s) => s.next);
  const prev = usePlayerStore((s) => s.prev);
  const setVolume = usePlayerStore((s) => s.setVolume);
  const toggleMute = usePlayerStore((s) => s.toggleMute);
  const toggleShuffle = usePlayerStore((s) => s.toggleShuffle);
  const cycleRepeat = usePlayerStore((s) => s.cycleRepeat);
  const setFullPlayerOpen = usePlayerStore((s) => s.setFullPlayerOpen);
  const setRightPanelOpen = usePlayerStore((s) => s.setRightPanelOpen);

  const { likedIds } = useLikes();
  const toggleLike = useToggleLike();

  const currentTrack =
    currentIndex >= 0 && currentIndex < queue.length ? queue[currentIndex] : undefined;
  const isLiked = currentTrack ? likedIds.has(currentTrack.id) : false;
  const moodTheme = sessionMood ? MOOD_THEMES[sessionMood] : null;
  const showWhy = user?.settings.showWhyThisSong ?? true;

  if (!currentTrack) {
    return (
      <footer className="fixed bottom-14 md:bottom-0 inset-x-0 z-30 h-14 md:h-20 bg-elevated/95 backdrop-blur border-t border-border px-4 flex items-center justify-between">
        <p className="text-xs sm:text-sm text-text-secondary">
          Pick a song or mood to start listening on BeatBox
        </p>
        <button
          type="button"
          onClick={() => startMoodMode('workout')}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-pill bg-card hover:bg-accent hover:text-black text-xs font-semibold text-text-primary border border-border transition-colors"
        >
          <Flame className="w-3.5 h-3.5 text-orange-400" />
          Workout Mode
        </button>
      </footer>
    );
  }

  return (
    <footer className="fixed bottom-14 md:bottom-0 inset-x-0 z-30 h-16 md:h-20 bg-elevated/95 backdrop-blur border-t border-border px-3 md:px-4 flex items-center justify-between gap-3">
      {/* Track Info */}
      <div className="flex items-center gap-3 min-w-0 flex-1 md:flex-initial md:w-[30%]">
        <img
          src={currentTrack.thumbnail || '/icons/icon.svg'}
          alt={currentTrack.cleanTitle}
          onClick={() => setFullPlayerOpen(true)}
          className="w-11 h-11 md:w-12 md:h-12 rounded-lg object-cover shrink-0 bg-card cursor-pointer"
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <p className="text-sm font-semibold text-text-primary truncate">
              {currentTrack.cleanTitle || currentTrack.title}
            </p>
            {showWhy && currentTrack.reason && (
              <span
                title={currentTrack.reason}
                aria-label={currentTrack.reason}
                className="text-accent shrink-0 cursor-help"
              >
                <Info className="w-3.5 h-3.5" />
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 text-xs text-text-secondary truncate">
            <Link
              to={`/artist/${encodeURIComponent(currentTrack.artist)}`}
              className="hover:underline truncate"
            >
              {currentTrack.artist}
            </Link>
            {moodTheme && (
              <span
                className={`hidden sm:inline-block px-1.5 py-0.2 rounded text-[10px] font-semibold border ${moodTheme.badgeClass}`}
              >
                {moodTheme.label}
              </span>
            )}
          </div>
        </div>
        <IconButton
          aria-label={isLiked ? 'Unlike current track' : 'Like current track'}
          active={isLiked}
          onClick={() => toggleLike(currentTrack, isLiked)}
        >
          <Heart className={`w-4 h-4 ${isLiked ? 'fill-current' : ''}`} />
        </IconButton>
      </div>

      {/* Mobile compact controls */}
      <div className="flex md:hidden items-center gap-1">
        <IconButton
          aria-label={isPlaying ? 'Pause' : 'Play'}
          onClick={togglePlay}
          className="bg-text-primary text-base hover:bg-white"
        >
          {isPlaying ? (
            <Pause className="w-4 h-4 fill-current" />
          ) : (
            <Play className="w-4 h-4 fill-current ml-0.5" />
          )}
        </IconButton>
        <IconButton aria-label="Next track" onClick={() => next()}>
          <SkipForward className="w-4 h-4" />
        </IconButton>
      </div>

      {/* Desktop Center Controls + Seek */}
      <div className="hidden md:flex flex-col items-center gap-1.5 flex-1 max-w-xl">
        <div className="flex items-center gap-2">
          <IconButton aria-label="Toggle shuffle" active={shuffle} onClick={toggleShuffle}>
            <Shuffle className="w-4 h-4" />
          </IconButton>
          <IconButton aria-label="Previous track" onClick={prev}>
            <SkipBack className="w-4 h-4 fill-current" />
          </IconButton>
          <button
            type="button"
            aria-label={isPlaying ? 'Pause' : 'Play'}
            onClick={togglePlay}
            className="w-9 h-9 rounded-full bg-text-primary text-base flex items-center justify-center hover:scale-105 transition-transform"
          >
            {isPlaying ? (
              <Pause className="w-4 h-4 fill-current" />
            ) : (
              <Play className="w-4 h-4 fill-current ml-0.5" />
            )}
          </button>
          <IconButton aria-label="Next track" onClick={() => next()}>
            <SkipForward className="w-4 h-4 fill-current" />
          </IconButton>
          <IconButton
            aria-label={`Repeat mode: ${repeat}`}
            active={repeat !== 'off'}
            onClick={cycleRepeat}
          >
            {repeat === 'one' ? (
              <Repeat1 className="w-4 h-4" />
            ) : (
              <Repeat className="w-4 h-4" />
            )}
          </IconButton>
        </div>

        <div className="w-full flex items-center gap-2">
          <span className="text-[11px] text-text-secondary tabular-nums w-9 text-right">
            {formatDuration(currentTime)}
          </span>
          <Slider
            value={currentTime}
            max={duration || currentTrack.durationSec || 100}
            onChange={seekTo}
            aria-label="Seek track position"
          />
          <span className="text-[11px] text-text-secondary tabular-nums w-9">
            {formatDuration(duration || currentTrack.durationSec)}
          </span>
        </div>
      </div>

      {/* Desktop Right Controls */}
      <div className="hidden md:flex items-center justify-end gap-2 w-[30%]">
        <a
          href={currentTrack.youtubeUrl}
          target="_blank"
          rel="noreferrer"
          aria-label="Open on YouTube"
          title="Open on YouTube"
          className="p-2 text-text-secondary hover:text-text-primary"
        >
          <ExternalLink className="w-4 h-4" />
        </a>

        <IconButton
          aria-label="Toggle queue panel"
          active={isRightPanelOpen}
          onClick={() => setRightPanelOpen(!isRightPanelOpen)}
        >
          <ListMusic className="w-4 h-4" />
        </IconButton>

        <div className="flex items-center gap-1.5 w-28">
          <IconButton aria-label={muted ? 'Unmute' : 'Mute'} onClick={toggleMute}>
            {muted || volume === 0 ? (
              <VolumeX className="w-4 h-4" />
            ) : (
              <Volume2 className="w-4 h-4" />
            )}
          </IconButton>
          <Slider
            value={muted ? 0 : volume}
            max={100}
            onChange={setVolume}
            aria-label="Volume"
          />
        </div>

        <IconButton
          aria-label="Expand video player"
          onClick={() => setFullPlayerOpen(true)}
        >
          <Maximize2 className="w-4 h-4" />
        </IconButton>
      </div>
    </footer>
  );
}
