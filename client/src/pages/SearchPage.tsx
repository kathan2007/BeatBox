import { MOOD_THEMES, type SearchResponse, type Track } from '@beatbox/shared';
import { useQuery } from '@tanstack/react-query';
import { Clock, Search as SearchIcon, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Virtuoso } from 'react-virtuoso';
import { SkeletonRow } from '../components/ui/Skeleton';
import { EmptyState, ErrorState } from '../components/ui/States';
import { TrackRow } from '../components/ui/TrackRow';
import { apiRequest } from '../lib/api';
import { useGuestLibraryStore } from '../stores/guest-library-store';
import { usePlayerStore } from '../stores/player-store';

export default function SearchPage({
  onOpenMenu,
}: {
  onOpenMenu: (track: Track) => void;
}) {
  const [input, setInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');

  const recentSearches = useGuestLibraryStore((s) => s.recentSearches);
  const addRecentSearch = useGuestLibraryStore((s) => s.addRecentSearch);
  const clearRecentSearches = useGuestLibraryStore((s) => s.clearRecentSearches);
  const setDegradedMode = usePlayerStore((s) => s.setDegradedMode);

  useEffect(() => {
    const timer = setTimeout(() => {
      const trimmed = input.trim();
      setDebouncedQuery(trimmed);
      if (trimmed.length >= 2) {
        addRecentSearch(trimmed);
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [input, addRecentSearch]);

  const searchQuery = useQuery({
    queryKey: ['yt-search', debouncedQuery],
    enabled: debouncedQuery.length > 0,
    queryFn: async ({ signal }) => {
      const params = new URLSearchParams({
        q: debouncedQuery,
        limit: '30',
      });
      const res = await apiRequest<SearchResponse>(`/api/search?${params.toString()}`, {
        signal,
      });
      if (res.degraded) setDegradedMode(true);
      return res;
    },
  });

  const tracks = searchQuery.data?.tracks ?? [];

  return (
    <div className="space-y-6">
      <div className="relative max-w-2xl">
        <SearchIcon className="w-5 h-5 text-text-secondary absolute left-4 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Search Hindi, Bollywood, Punjabi, or English songs..."
          aria-label="Search songs"
          style={{ color: '#F5F5F7', WebkitTextFillColor: '#F5F5F7', caretColor: '#22C55E' }}
          className="w-full pl-12 pr-10 py-3 rounded-pill bg-[#1B1B24] border border-border text-sm sm:text-base text-[#F5F5F7] placeholder:text-[#A1A1AA] focus:border-accent"
        />
        {input && (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => {
              setInput('');
              setDebouncedQuery('');
            }}
            className="absolute right-3.5 top-1/2 -translate-y-1/2 text-text-secondary hover:text-text-primary"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {!debouncedQuery ? (
        <div className="space-y-8">
          {recentSearches.length > 0 && (
            <section>
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-base font-bold flex items-center gap-2">
                  <Clock className="w-4 h-4 text-text-secondary" />
                  Recent Searches
                </h2>
                <button
                  type="button"
                  onClick={clearRecentSearches}
                  className="text-xs text-text-secondary hover:text-text-primary"
                >
                  Clear
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {recentSearches.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => setInput(q)}
                    className="px-3.5 py-1.5 rounded-pill bg-card border border-border text-xs font-medium text-text-primary hover:border-accent"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </section>
          )}

          <section>
            <h2 className="text-xl font-bold mb-4">Browse Moods</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
              {Object.values(MOOD_THEMES).map((m) => (
                <Link
                  key={m.id}
                  to={`/mood/${m.id}`}
                  style={{ backgroundColor: m.color }}
                  className="h-24 rounded-card p-4 flex items-end font-bold text-lg text-white shadow-md hover:brightness-110 transition-all"
                >
                  {m.label}
                </Link>
              ))}
            </div>
          </section>
        </div>
      ) : searchQuery.isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 8 }).map((_, i) => (
            <SkeletonRow key={i} />
          ))}
        </div>
      ) : searchQuery.isError ? (
        <ErrorState
          message="Search failed. Please check your connection and try again."
          onRetry={() => searchQuery.refetch()}
        />
      ) : tracks.length === 0 ? (
        <EmptyState
          title="No songs found"
          description={`No playable songs matched "${debouncedQuery}".`}
        />
      ) : (
        <Virtuoso
          useWindowScroll
          data={tracks}
          itemContent={(idx, track) => (
            <TrackRow
              track={track}
              index={idx}
              resetMoodOnPlay
              onOpenMenu={onOpenMenu}
            />
          )}
        />
      )}
    </div>
  );
}
