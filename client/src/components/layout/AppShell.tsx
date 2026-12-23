import { APP_CONFIG } from '@beatbox/shared';
import {
  AlertTriangle,
  Flame,
  Heart,
  Home,
  Library,
  LogIn,
  Plus,
  Search,
  Settings,
  User as UserIcon,
  WifiOff,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { ImportGuestModal } from '../modals/ImportGuestModal';
import { OnboardingModal } from '../modals/OnboardingModal';
import { PlayerBar } from '../player/PlayerBar';
import { usePlayerActions } from '../player/PlayerProvider';
import { QueuePanel } from '../player/QueuePanel';
import { VideoDock } from '../player/VideoDock';
import { useAuthStore } from '../../stores/auth-store';
import { usePlayerStore } from '../../stores/player-store';

interface AppShellProps {
  children: ReactNode;
  onCreatePlaylist: () => void;
}

export function AppShell({ children, onCreatePlaylist }: AppShellProps) {
  const user = useAuthStore((s) => s.user);
  const isRightPanelOpen = usePlayerStore((s) => s.isRightPanelOpen);
  const hasCurrentTrack = usePlayerStore((s) => s.currentIndex >= 0 && s.queue.length > 0);
  const degradedMode = usePlayerStore((s) => s.degradedMode);
  const { startMoodMode } = usePlayerActions();
  const navigate = useNavigate();

  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const [isLg, setIsLg] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 1024px)').matches : true
  );

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const onChange = (e: MediaQueryListEvent) => setIsLg(e.matches);
    setIsLg(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
      isActive
        ? 'bg-card text-text-primary'
        : 'text-text-secondary hover:text-text-primary hover:bg-card/50'
    }`;

  return (
    <div className="min-h-screen bg-base text-text-primary flex flex-col">
      <div className="flex flex-1 min-h-0">
        {/* Desktop Left Sidebar */}
        <aside className="hidden md:flex flex-col w-60 shrink-0 bg-elevated border-r border-border p-4 pb-24 sticky top-0 h-screen">
          <Link to="/" className="flex items-center gap-2.5 px-2 mb-6">
            <img src="/icons/icon.svg" alt={APP_CONFIG.name} className="w-8 h-8" />
            <span className="text-lg font-extrabold tracking-tight">{APP_CONFIG.name}</span>
          </Link>

          <nav className="space-y-1" aria-label="Main navigation">
            <NavLink to="/" end className={navLinkClass}>
              <Home className="w-4 h-4" />
              Home
            </NavLink>
            <NavLink to="/search" className={navLinkClass}>
              <Search className="w-4 h-4" />
              Search
            </NavLink>
            <NavLink to="/library" className={navLinkClass}>
              <Library className="w-4 h-4" />
              Your Library
            </NavLink>
          </nav>

          <div className="mt-6 pt-5 border-t border-border space-y-1">
            <button
              type="button"
              onClick={onCreatePlaylist}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-text-secondary hover:text-text-primary hover:bg-card/50 transition-colors"
            >
              <Plus className="w-4 h-4" />
              Create Playlist
            </button>
            <NavLink to="/library?tab=likes" className={navLinkClass}>
              <Heart className="w-4 h-4 text-accent" />
              Liked Songs
            </NavLink>
            <button
              type="button"
              onClick={() => startMoodMode('workout')}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-text-secondary hover:text-orange-400 hover:bg-card/50 transition-colors"
            >
              <Flame className="w-4 h-4" />
              Workout Mode
            </button>
          </div>

          <div className="mt-auto pt-4 border-t border-border space-y-1">
            <NavLink to="/settings" className={navLinkClass}>
              <Settings className="w-4 h-4" />
              Settings
            </NavLink>
            {user ? (
              <button
                type="button"
                onClick={() => navigate('/settings')}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg bg-card/70 text-left hover:bg-card"
              >
                <div className="w-7 h-7 rounded-full bg-accent/20 text-accent flex items-center justify-center text-xs font-bold shrink-0">
                  {user.displayName.charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold truncate">{user.displayName}</p>
                  <p className="text-[11px] text-text-secondary truncate">{user.email}</p>
                </div>
              </button>
            ) : (
              <Link
                to="/login"
                className="flex items-center gap-2.5 px-3 py-2.5 rounded-lg bg-accent text-black font-semibold text-sm justify-center hover:brightness-110"
              >
                <LogIn className="w-4 h-4" />
                Sign In
              </Link>
            )}
          </div>
        </aside>

        {/* Center Main Content */}
        <main className="flex-1 min-w-0 pb-36 md:pb-24">
          <header className="flex md:hidden items-center justify-between px-4 py-3 border-b border-border bg-elevated/90 backdrop-blur sticky top-0 z-20">
            <Link to="/" className="flex items-center gap-2">
              <img src="/icons/icon.svg" alt={APP_CONFIG.name} className="w-7 h-7" />
              <span className="font-bold text-base">{APP_CONFIG.name}</span>
            </Link>
            <div className="flex items-center gap-2">
              {user ? (
                <Link
                  to="/settings"
                  aria-label="Account settings"
                  className="w-8 h-8 rounded-full bg-accent/20 text-accent flex items-center justify-center text-xs font-bold"
                >
                  {user.displayName.charAt(0).toUpperCase()}
                </Link>
              ) : (
                <Link
                  to="/login"
                  className="px-3 py-1.5 rounded-pill bg-accent text-black text-xs font-semibold"
                >
                  Sign In
                </Link>
              )}
            </div>
          </header>

          {isOffline && (
            <div className="bg-danger/20 border-b border-danger/40 px-4 py-2 text-xs text-text-primary flex items-center gap-2">
              <WifiOff className="w-4 h-4 text-danger shrink-0" />
              You are offline. Cached app shell is active, but YouTube playback requires a network connection.
            </div>
          )}
          {degradedMode && !isOffline && (
            <div className="bg-amber-500/15 border-b border-amber-500/30 px-4 py-2 text-xs text-amber-200 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              Showing saved results from local catalog (YouTube quota limit reached or upstream unavailable).
            </div>
          )}

          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5">{children}</div>

          <footer className="max-w-7xl mx-auto px-4 sm:px-6 py-6 border-t border-border/50 text-xs text-text-secondary flex flex-wrap items-center justify-between gap-2">
            <span>{APP_CONFIG.poweredByText}</span>
            <div className="flex items-center gap-4">
              <a
                href={APP_CONFIG.youtubeTosUrl}
                target="_blank"
                rel="noreferrer"
                className="underline hover:text-text-primary"
              >
                YouTube Terms of Service
              </a>
              <a
                href={APP_CONFIG.googlePrivacyUrl}
                target="_blank"
                rel="noreferrer"
                className="underline hover:text-text-primary"
              >
                Google Privacy Policy
              </a>
            </div>
          </footer>
        </main>

        {/* Desktop Collapsible Right Panel (space at top for docked VideoDock when playing) */}
        {isLg && isRightPanelOpen && (
          <aside
            className={`flex flex-col w-72 shrink-0 bg-elevated border-l border-border pb-20 sticky top-0 h-screen ${
              hasCurrentTrack ? 'pt-[237px]' : ''
            }`}
          >
            <div className="flex-1 min-h-0">
              <QueuePanel />
            </div>
          </aside>
        )}
      </div>

      {/* Single persistent VideoDock (never unmounts) */}
      <VideoDock isInlineDesktop={isLg && isRightPanelOpen} />
      <PlayerBar />

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 inset-x-0 z-30 h-14 md:hidden bg-elevated border-t border-border grid grid-cols-4"
      >
        <NavLink
          to="/"
          end
          className={({ isActive }) =>
            `flex flex-col items-center justify-center text-[11px] gap-0.5 ${
              isActive ? 'text-accent' : 'text-text-secondary'
            }`
          }
        >
          <Home className="w-5 h-5" />
          Home
        </NavLink>
        <NavLink
          to="/search"
          className={({ isActive }) =>
            `flex flex-col items-center justify-center text-[11px] gap-0.5 ${
              isActive ? 'text-accent' : 'text-text-secondary'
            }`
          }
        >
          <Search className="w-5 h-5" />
          Search
        </NavLink>
        <NavLink
          to="/library"
          className={({ isActive }) =>
            `flex flex-col items-center justify-center text-[11px] gap-0.5 ${
              isActive ? 'text-accent' : 'text-text-secondary'
            }`
          }
        >
          <Library className="w-5 h-5" />
          Library
        </NavLink>
        <NavLink
          to="/settings"
          className={({ isActive }) =>
            `flex flex-col items-center justify-center text-[11px] gap-0.5 ${
              isActive ? 'text-accent' : 'text-text-secondary'
            }`
          }
        >
          <UserIcon className="w-5 h-5" />
          Settings
        </NavLink>
      </nav>

      <OnboardingModal />
      <ImportGuestModal />
    </div>
  );
}
