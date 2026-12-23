import {
  MOOD_THEMES,
  type MoodId,
  type RecommendationsHomeResponse,
  type Track,
  type TrackListResponse,
} from '@beatbox/shared';
import { useQuery } from '@tanstack/react-query';
import { Flame, HeartHandshake, Headphones, Music, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import { usePlayerActions } from '../components/player/PlayerProvider';
import { Carousel } from '../components/ui/Carousel';
import { SectionHeader } from '../components/ui/ChipTabs';
import { SkeletonCarousel } from '../components/ui/Skeleton';
import { ErrorState } from '../components/ui/States';
import { TrackCard } from '../components/ui/TrackCard';
import { apiRequest } from '../lib/api';
import { getTimeOfDayGreeting } from '../lib/format';
import { useAuthStore } from '../stores/auth-store';
import { usePlayerStore } from '../stores/player-store';

function useMoodCarousel(key: string, url: string) {
  const setDegradedMode = usePlayerStore((s) => s.setDegradedMode);
  return useQuery({
    queryKey: ['home-mood', key],
    queryFn: async () => {
      const res = await apiRequest<TrackListResponse>(url);
      if (res.degraded) setDegradedMode(true);
      return res.tracks;
    },
    staleTime: 5 * 60 * 1000,
  });
}

function MoodCarouselSection({
  title,
  mood,
  query,
  onOpenMenu,
}: {
  title: string;
  mood: MoodId;
  query: ReturnType<typeof useMoodCarousel>;
  onOpenMenu: (track: Track) => void;
}) {
  if (query.isLoading) return <SkeletonCarousel />;
  if (query.isError) {
    return (
      <section>
        <SectionHeader title={title} />
        <ErrorState message={`Could not load ${title}.`} onRetry={() => query.refetch()} />
      </section>
    );
  }
  const tracks = query.data ?? [];
  if (tracks.length === 0) return null;

  return (
    <section>
      <SectionHeader
        title={title}
        action={
          <Link
            to={`/mood/${mood}`}
            className="text-xs font-semibold text-text-secondary hover:text-text-primary"
          >
            See all
          </Link>
        }
      />
      <Carousel>
        {tracks.map((track) => (
          <TrackCard
            key={track.id}
            track={track}
            queueContext={tracks}
            onOpenMenu={onOpenMenu}
          />
        ))}
      </Carousel>
    </section>
  );
}

const MOOD_BUTTONS: Array<{ id: MoodId; icon: typeof Flame }> = [
  { id: 'romantic', icon: HeartHandshake },
  { id: 'workout', icon: Flame },
  { id: 'party', icon: Music },
  { id: 'sad', icon: Headphones },
  { id: 'chill', icon: Sparkles },
];

export default function HomePage({ onOpenMenu }: { onOpenMenu: (track: Track) => void }) {
  const user = useAuthStore((s) => s.user);
  const { startMoodMode } = usePlayerActions();
  const setDegradedMode = usePlayerStore((s) => s.setDegradedMode);

  const recsQuery = useQuery({
    queryKey: ['recommendations-home', user?.id ?? 'guest'],
    queryFn: async () => {
      const res = await apiRequest<RecommendationsHomeResponse>('/api/recommendations/home');
      if (res.degraded) setDegradedMode(true);
      return res;
    },
    staleTime: 2 * 60 * 1000,
  });

  const trendingHindi = useMoodCarousel('trending-hi', '/api/browse/romantic?lang=hi&limit=14');
  const workoutHindi = useMoodCarousel('workout-hi', '/api/browse/workout?lang=hi&limit=14');
  const romanticHits = useMoodCarousel('romantic', '/api/browse/romantic?limit=14');
  const partyMix = useMoodCarousel('party', '/api/browse/party?limit=14');
  const sadSongs = useMoodCarousel('sad', '/api/browse/sad?limit=14');
  const chillLofi = useMoodCarousel('chill', '/api/browse/chill?limit=14');

  return (
    <div className="space-y-8">
      {/* Greeting + Mood Mode Quick-Starts */}
      <div className="rounded-card bg-gradient-to-r from-elevated via-card to-elevated border border-border p-5 space-y-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            {getTimeOfDayGreeting()}
            {user ? `, ${user.displayName}` : ''}
          </h1>
          <p className="text-sm text-text-secondary mt-1">
            Hindi, Bollywood &amp; Global music — pick a mood and let the vibe flow.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {MOOD_BUTTONS.map(({ id, icon: Icon }) => {
            const theme = MOOD_THEMES[id];
            return (
              <button
                key={id}
                type="button"
                onClick={() => startMoodMode(id)}
                style={{ borderColor: `${theme.color}66` }}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-pill bg-base/80 hover:bg-card border text-xs sm:text-sm font-semibold text-text-primary transition-all hover:-translate-y-0.5"
              >
                <Icon className="w-4 h-4" style={{ color: theme.color }} />
                {theme.label} Mode
              </button>
            );
          })}
        </div>
      </div>

      {/* Mood Tiles */}
      <section>
        <h2 className="text-lg font-bold mb-3">Browse by Mood</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
          {Object.values(MOOD_THEMES).map((m) => (
            <Link
              key={m.id}
              to={`/mood/${m.id}`}
              style={{ backgroundColor: m.color }}
              className="h-20 rounded-card p-3.5 flex items-end font-bold text-base text-white shadow hover:brightness-110 transition-all"
            >
              {m.label}
            </Link>
          ))}
        </div>
      </section>

      {/* Personalized Recommendations */}
      {recsQuery.isLoading ? (
        <SkeletonCarousel />
      ) : (
        recsQuery.data &&
        !recsQuery.data.coldStart &&
        recsQuery.data.sections.map((section) =>
          section.tracks.length > 0 ? (
            <section key={section.id}>
              <SectionHeader
                title={section.title}
                subtitle={section.subtitle}
                action={
                  section.id === 'made-for-you' ? (
                    <span className="inline-flex items-center gap-1 text-xs text-accent font-medium">
                      <Sparkles className="w-3.5 h-3.5" /> Personalized
                    </span>
                  ) : undefined
                }
              />
              <Carousel>
                {section.tracks.map((track) => (
                  <TrackCard
                    key={track.id}
                    track={track}
                    queueContext={section.tracks}
                    onOpenMenu={onOpenMenu}
                  />
                ))}
              </Carousel>
            </section>
          ) : null
        )
      )}

      <MoodCarouselSection title="Trending Hindi" mood="romantic" query={trendingHindi} onOpenMenu={onOpenMenu} />
      <MoodCarouselSection title="Workout Hindi" mood="workout" query={workoutHindi} onOpenMenu={onOpenMenu} />
      <MoodCarouselSection title="Romantic Hits" mood="romantic" query={romanticHits} onOpenMenu={onOpenMenu} />
      <MoodCarouselSection title="Party Mix" mood="party" query={partyMix} onOpenMenu={onOpenMenu} />
      <MoodCarouselSection title="Sad Songs" mood="sad" query={sadSongs} onOpenMenu={onOpenMenu} />
      <MoodCarouselSection title="Chill / Lofi" mood="chill" query={chillLofi} onOpenMenu={onOpenMenu} />
    </div>
  );
}
