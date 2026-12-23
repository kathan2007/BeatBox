export const APP_CONFIG = {
  name: 'BeatBox',
  tagline: 'Hindi, Bollywood & Global music discovery',
  accentColor: '#22C55E',
  poweredByText: 'Powered by YouTube',
  youtubeTosUrl: 'https://www.youtube.com/t/terms',
  googlePrivacyUrl: 'https://policies.google.com/privacy',
} as const;

export const MOOD_THEMES = {
  romantic: {
    id: 'romantic',
    label: 'Romantic',
    color: '#E11D48',
    badgeClass: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
    gradientFrom: '#881337',
  },
  workout: {
    id: 'workout',
    label: 'Workout',
    color: '#EA580C',
    badgeClass: 'bg-orange-500/20 text-orange-300 border-orange-500/40',
    gradientFrom: '#7C2D12',
  },
  sad: {
    id: 'sad',
    label: 'Sad',
    color: '#4F46E5',
    badgeClass: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40',
    gradientFrom: '#312E81',
  },
  party: {
    id: 'party',
    label: 'Party',
    color: '#9333EA',
    badgeClass: 'bg-purple-500/20 text-purple-300 border-purple-500/40',
    gradientFrom: '#581C87',
  },
  chill: {
    id: 'chill',
    label: 'Chill',
    color: '#0D9488',
    badgeClass: 'bg-teal-500/20 text-teal-300 border-teal-500/40',
    gradientFrom: '#134E4A',
  },
} as const;

export type MoodId = keyof typeof MOOD_THEMES;

export const TASTE_WEIGHTS = {
  like: 3,
  unlike: -3,
  complete: 2,
  skipEarlyArtist: -2,
  skipEarlyMood: -1,
  addToPlaylist: 2,
} as const;
