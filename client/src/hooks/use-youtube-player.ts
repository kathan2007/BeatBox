import { useCallback, useEffect, useRef, useState } from 'react';

interface YTPlayerInstance {
  loadVideoById: (videoId: string, startSeconds?: number) => void;
  cueVideoById: (videoId: string, startSeconds?: number) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  setVolume: (volume: number) => void;
  mute: () => void;
  unMute: () => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  destroy: () => void;
}

interface YTGlobal {
  Player: new (
    el: HTMLElement | string,
    options: {
      height?: string | number;
      width?: string | number;
      videoId?: string;
      playerVars?: Record<string, number | string>;
      events?: {
        onReady?: () => void;
        onStateChange?: (e: { data: number }) => void;
        onError?: (e: { data: number }) => void;
      };
    }
  ) => YTPlayerInstance;
  PlayerState: {
    ENDED: 0;
    PLAYING: 1;
    PAUSED: 2;
    BUFFERING: 3;
    CUED: 5;
  };
}

declare global {
  interface Window {
    YT?: YTGlobal;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let apiLoadPromise: Promise<YTGlobal> | null = null;

function loadYouTubeIframeApi(): Promise<YTGlobal> {
  if (window.YT?.Player) {
    return Promise.resolve(window.YT);
  }
  if (apiLoadPromise) return apiLoadPromise;

  apiLoadPromise = new Promise<YTGlobal>((resolve) => {
    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prevCallback?.();
      if (window.YT) resolve(window.YT);
    };
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    script.async = true;
    document.head.appendChild(script);
  });

  return apiLoadPromise;
}

export interface UseYouTubePlayerOptions {
  containerRef: React.RefObject<HTMLDivElement>;
  onEnded: () => void;
  onStatePlayingChange: (playing: boolean) => void;
  onError: (code: number) => void;
  onProgress: (currentTime: number, duration: number) => void;
}

export function useYouTubePlayer({
  containerRef,
  onEnded,
  onStatePlayingChange,
  onError,
  onProgress,
}: UseYouTubePlayerOptions) {
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const [ready, setReady] = useState(false);

  const callbacksRef = useRef({
    onEnded,
    onStatePlayingChange,
    onError,
    onProgress,
  });
  callbacksRef.current = {
    onEnded,
    onStatePlayingChange,
    onError,
    onProgress,
  };

  useEffect(() => {
    let mounted = true;

    loadYouTubeIframeApi().then((YT) => {
      if (!mounted || !containerRef.current || playerRef.current) return;

      playerRef.current = new YT.Player(containerRef.current, {
        width: '100%',
        height: '100%',
        playerVars: {
          autoplay: 0,
          controls: 1,
          rel: 0,
          modestbranding: 1,
          playsinline: 1,
          enablejsapi: 1,
          origin: window.location.origin,
        },
        events: {
          onReady: () => {
            if (mounted) setReady(true);
          },
          onStateChange: (event) => {
            if (event.data === 0) {
              callbacksRef.current.onEnded();
            } else if (event.data === 1) {
              callbacksRef.current.onStatePlayingChange(true);
            } else if (event.data === 2) {
              callbacksRef.current.onStatePlayingChange(false);
            }
          },
          onError: (event) => {
            callbacksRef.current.onError(event.data);
          },
        },
      });
    });

    return () => {
      mounted = false;
      playerRef.current?.destroy();
      playerRef.current = null;
      setReady(false);
    };
  }, [containerRef]);

  // Poll currentTime every 500ms
  useEffect(() => {
    if (!ready) return;
    const interval = setInterval(() => {
      const p = playerRef.current;
      if (!p) return;
      try {
        const cur = p.getCurrentTime();
        const dur = p.getDuration();
        if (Number.isFinite(cur) && Number.isFinite(dur)) {
          callbacksRef.current.onProgress(cur, dur);
        }
      } catch {
        // Ignore transient player reads
      }
    }, 500);
    return () => clearInterval(interval);
  }, [ready]);

  const loadVideo = useCallback(
    (videoId: string, autoplay: boolean, startSeconds = 0) => {
      const p = playerRef.current;
      if (!p || !ready) return;
      if (autoplay) {
        p.loadVideoById(videoId, startSeconds);
      } else {
        p.cueVideoById(videoId, startSeconds);
      }
    },
    [ready]
  );

  const play = useCallback(() => {
    playerRef.current?.playVideo();
  }, []);

  const pause = useCallback(() => {
    playerRef.current?.pauseVideo();
  }, []);

  const seekTo = useCallback((seconds: number) => {
    playerRef.current?.seekTo(seconds, true);
  }, []);

  const setVolume = useCallback((vol: number) => {
    playerRef.current?.setVolume(Math.max(0, Math.min(100, vol)));
  }, []);

  const setMuted = useCallback((muted: boolean) => {
    if (muted) playerRef.current?.mute();
    else playerRef.current?.unMute();
  }, []);

  return {
    ready,
    loadVideo,
    play,
    pause,
    seekTo,
    setVolume,
    setMuted,
  };
}
