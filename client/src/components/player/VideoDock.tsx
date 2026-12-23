import { MOOD_THEMES } from '@beatbox/shared';
import { ChevronDown, ExternalLink, Maximize2, Pause, Play, SkipForward } from 'lucide-react';
import { usePlayerStore } from '../../stores/player-store';
import { IconButton } from '../ui/IconButton';
import { usePlayerActions } from './PlayerProvider';

/**
 * Single persistent VideoDock holding the official YouTube IFrame Player.
 * IMPORTANT: Never conditionally unmount `playerContainerRef` across states
 * (!currentTrack, inline right-panel, floating mobile, or full-screen),
 * so YT.Player stays mounted and plays reliably.
 */
export function VideoDock({ isInlineDesktop }: { isInlineDesktop: boolean }) {
  const { playerContainerRef } = usePlayerActions();
  const queue = usePlayerStore((s) => s.queue);
  const currentIndex = usePlayerStore((s) => s.currentIndex);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const isFullPlayerOpen = usePlayerStore((s) => s.isFullPlayerOpen);
  const sessionMood = usePlayerStore((s) => s.sessionMood);
  const togglePlay = usePlayerStore((s) => s.togglePlay);
  const next = usePlayerStore((s) => s.next);
  const setFullPlayerOpen = usePlayerStore((s) => s.setFullPlayerOpen);

  const currentTrack =
    currentIndex >= 0 && currentIndex < queue.length ? queue[currentIndex] : undefined;
  const moodTheme = sessionMood ? MOOD_THEMES[sessionMood] : null;

  const wrapperClass = !currentTrack
    ? 'fixed -bottom-[260px] right-4 w-[200px] h-[200px] pointer-events-none'
    : isFullPlayerOpen
    ? 'fixed inset-0 z-50 flex flex-col p-4 sm:p-6 overflow-y-auto'
    : isInlineDesktop
    ? 'fixed top-0 right-0 z-20 w-72 bg-card/95 border-l border-b border-border flex flex-col'
    : 'fixed bottom-32 md:bottom-24 right-3 md:right-4 z-40 rounded-card bg-elevated border border-border shadow-2xl overflow-hidden flex flex-col';

  const frameBoxClass = !currentTrack
    ? 'w-[200px] h-[200px]'
    : isFullPlayerOpen
    ? 'w-full max-w-3xl mx-auto aspect-video min-h-[200px] min-w-[200px] rounded-card overflow-hidden bg-black border border-border shadow-2xl'
    : isInlineDesktop
    ? 'w-full min-w-[200px] h-[200px] bg-black'
    : 'w-[220px] h-[200px] md:w-[320px] md:h-[200px] bg-black shrink-0';

  return (
    <div
      style={
        currentTrack && isFullPlayerOpen
          ? {
              background: moodTheme
                ? `linear-gradient(180deg, ${moodTheme.gradientFrom} 0%, #0B0B0F 70%)`
                : '#0B0B0F',
            }
          : undefined
      }
      className={wrapperClass}
    >
      {/* Full-screen header */}
      {currentTrack && isFullPlayerOpen && (
        <div className="max-w-3xl w-full mx-auto flex items-center justify-between mb-4">
          <IconButton
            aria-label="Minimize video player"
            onClick={() => setFullPlayerOpen(false)}
          >
            <ChevronDown className="w-6 h-6" />
          </IconButton>
          {moodTheme && (
            <span
              className={`px-3 py-1 rounded-pill text-xs font-semibold border ${moodTheme.badgeClass}`}
            >
              {moodTheme.label} Vibe
            </span>
          )}
          <a
            href={currentTrack.youtubeUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-xs text-text-secondary hover:text-text-primary"
          >
            Open on YouTube <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      )}

      {/* Docked / Floating header */}
      {currentTrack && !isFullPlayerOpen && (
        <div className="flex items-center justify-between px-3 py-2 bg-card border-b border-border/70 gap-2">
          <span className="text-xs font-bold text-text-primary truncate">
            {isInlineDesktop ? 'Now Playing' : currentTrack.cleanTitle || currentTrack.title}
          </span>
          <IconButton
            aria-label="Expand video player"
            onClick={() => setFullPlayerOpen(true)}
            className="p-1 shrink-0"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </IconButton>
        </div>
      )}

      {/* Single persistent YT.Player mount container */}
      <div className={frameBoxClass}>
        <div ref={playerContainerRef} className="w-full h-full" />
      </div>

      {/* Full-screen track info */}
      {currentTrack && isFullPlayerOpen && (
        <div className="max-w-3xl w-full mx-auto mt-5 text-center">
          <h2 className="text-xl sm:text-2xl font-bold text-text-primary">
            {currentTrack.cleanTitle || currentTrack.title}
          </h2>
          <p className="text-sm text-text-secondary mt-1">{currentTrack.artist}</p>
          {currentTrack.reason && (
            <p className="text-xs text-accent mt-2">{currentTrack.reason}</p>
          )}
        </div>
      )}

      {/* Mobile floating external controls */}
      {currentTrack && !isFullPlayerOpen && !isInlineDesktop && (
        <div className="flex md:hidden items-center justify-between px-2 py-1 bg-card border-t border-border/70">
          <IconButton
            aria-label={isPlaying ? 'Pause' : 'Play'}
            onClick={togglePlay}
            className="p-1"
          >
            {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
          </IconButton>
          <IconButton aria-label="Next track" onClick={() => next()} className="p-1">
            <SkipForward className="w-4 h-4" />
          </IconButton>
          <a
            href={currentTrack.youtubeUrl}
            target="_blank"
            rel="noreferrer"
            aria-label="Open on YouTube"
            className="p-1 text-text-secondary hover:text-text-primary"
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      )}
    </div>
  );
}
