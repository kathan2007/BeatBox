import type { MoodTag, TrackEnergy, TrackLanguage } from '@beatbox/shared';

const NOISE_PATTERNS = [
  /\(\s*(official\s*(music\s*)?video|official\s*audio|lyrical(\s*video)?|full\s*(video\s*)?song|audio(\s*song)?|video\s*song|4k|hd|uhd|hq|live|teaser|promo)\s*\)/gi,
  /\[\s*(official\s*(music\s*)?video|official\s*audio|lyrical(\s*video)?|full\s*(video\s*)?song|audio|4k|hd)\s*\]/gi,
  /\b(official\s*music\s*video|official\s*video|official\s*audio|lyrical\s*video|full\s*video\s*song|full\s*song|4k\s*video)\b/gi,
];

const MOOD_DICTIONARIES: Record<MoodTag, string[]> = {
  romantic: [
    'romantic', 'love', 'ishq', 'pyaar', 'pyar', 'mohabbat', 'dil', 'tum hi ho',
    'kesariya', 'apna bana le', 'raataan', 'tera', 'tere', 'humsafar', 'janam',
    'piya', 'aashiq', 'saathiya', 'jaan', 'perfect', 'adore', 'valentine', 'crush',
    'senorita', 'zaalima', 'samjhawan', 'gerua', 'khairiyat', 'shayad',
  ],
  workout: [
    'workout', 'gym', 'fitness', 'motivation', 'motivational', 'beast', 'fateh',
    'pump', 'cardio', 'running', 'training', 'power', 'kar har maidaan', 'dangal',
    'zinda', 'chak de', 'brothers anthem', 'sultan', 'bhaag', 'stronger', 'unstoppable',
    'till i collapse', 'eye of the tiger', 'believer', 'phonk',
  ],
  sad: [
    'sad', 'dard', 'bewafa', 'judaai', 'broken', 'heartbreak', 'alone', 'tears',
    'tanhai', 'rona', 'channa mereya', 'agar tum saath ho', 'tumhare bina', 'alvida',
    'bekhayali', 'tadap', 'hamdard', 'phir bhi tumko', 'someone like you', 'hurt',
    'crying', 'pain', 'miss you', 'emraan', 'arijit sad',
  ],
  party: [
    'party', 'dj', 'remix', 'dance', 'club', 'bass', 'nachde', 'bhangra', 'disco',
    'saturday', 'weekend', 'kala chashma', 'kar gayi chull', 'badtameez', 'garmi',
    'hookah bar', 'nashe si', 'gallan goodiyaan', 'edm', 'club mix', 'mashup',
    'bombay', 'swag', 'patiala', 'tauba', 'badshah', 'honey singh',
  ],
  chill: [
    'lofi', 'lo-fi', 'slowed', 'reverb', 'acoustic', 'chill', 'unplugged', 'ambient',
    'relax', 'calm', 'sleep', 'study', 'coffee', 'sukoon', 'ilahi', 'kabira',
    'kun faya kun', 'khwab', 'night drive', 'rain', 'soft', 'mellow', 'indie',
  ],
  devotional: [
    'bhajan', 'aarti', 'chalisa', 'mantra', 'hanuman', 'shiv', 'krishna', 'ram',
    'devotional', 'sufi', 'qawwali', 'naat', 'shabad', 'gurbani', 'ganpati',
  ],
  motivational: [
    'motivational', 'inspire', 'inspirational', 'lakshya', 'kar har maidaan',
    'ashaayein', 'zindagi', 'rise', 'dream', 'victory', 'champion', 'hustle',
  ],
};

const PUNJABI_HINTS = [
  'punjabi', 'bhangra', 'sidhu moose wala', 'diljit', 'ap dhillon', 'karan aujla',
  'shubh', 'guru randhawa', 'hardy sandhu', 'jass manak', 'parmish', 'patiala',
  'mundiyan', 'laung', 'koka', 'brown munde', 'excuses', 'insane', 'b praak',
  'desi melodies', 'mann bharryaa',
];

const GUJARATI_HINTS = [
  'gujarati', 'garba', 'dandiya', 'kinjal dave', 'geeta rabari', 'kirtidan',
  'jignesh kaviraj', 'chogada', 'kamariya', 'dholida',
];

const HINDI_HINTS = [
  'hindi', 'bollywood', 'arijit', 'shreya ghoshal', 'jubin', 'atif aslam',
  'sonu nigam', 'kishore kumar', 'lata', 'rahat', 'pritam', 'a.r. rahman',
  't-series', 'sony music india', 'zee music', 'yrf', 'saregama', 'tips official',
  'ishq', 'pyaar', 'dil', 'tum', 'tere', 'tera', 'mere', 'meri', 'zindagi',
  'dard', 'mohabbat', 'channa', 'kesariya', 'apna', 'kabira', 'khairiyat',
];

const HIGH_ENERGY_KEYWORDS = [
  'remix', 'dj', 'bass', 'edm', 'club', 'dance', 'party', 'workout', 'gym',
  'phonk', 'bhangra', 'fast', 'pump', 'beast', 'trap', 'rap', 'hip hop',
];

const LOW_ENERGY_KEYWORDS = [
  'lofi', 'lo-fi', 'slowed', 'reverb', 'acoustic', 'unplugged', 'chill', 'calm',
  'ambient', 'sleep', 'piano', 'instrumental', 'soft', 'sad',
];

export function parseIsoDuration(iso: string): number {
  const match = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i.exec(iso.trim());
  if (!match) return 0;
  const hours = Number(match[1] ?? 0);
  const minutes = Number(match[2] ?? 0);
  const seconds = Number(match[3] ?? 0);
  return hours * 3600 + minutes * 60 + seconds;
}

export function cleanTrackTitle(rawTitle: string): string {
  let cleaned = rawTitle;
  for (const pattern of NOISE_PATTERNS) {
    cleaned = cleaned.replace(pattern, ' ');
  }
  cleaned = cleaned
    .replace(/\(\s*from\s*["'“][^"'”]+["'”]\s*\)/gi, ' ')
    .replace(/\|\s*$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return cleaned || rawTitle.trim();
}

function cleanChannelName(channelTitle: string): string {
  return channelTitle
    .replace(/\s*-\s*Topic$/i, '')
    .replace(/\b(VEVO|Official|Music|Records)\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim() || channelTitle.trim();
}

export function parseArtistAndTitle(
  rawTitle: string,
  channelTitle: string
): { cleanTitle: string; artist: string } {
  const stripped = cleanTrackTitle(rawTitle);

  // Pattern: "Song | Artist" or "Song | Movie | Artist"
  if (stripped.includes('|')) {
    const parts = stripped.split('|').map((p) => p.trim()).filter(Boolean);
    if (parts.length >= 2) {
      const titlePart = parts[0];
      const candidateArtist = parts[1];
      return {
        cleanTitle: titlePart,
        artist: candidateArtist.length <= 45 ? candidateArtist : cleanChannelName(channelTitle),
      };
    }
  }

  // Pattern: "Artist - Song"
  if (stripped.includes(' - ')) {
    const [left, ...rest] = stripped.split(' - ').map((p) => p.trim());
    const right = rest.join(' - ').trim();
    if (left && right) {
      return {
        artist: left.length <= 45 ? left : cleanChannelName(channelTitle),
        cleanTitle: right,
      };
    }
  }

  return {
    cleanTitle: stripped,
    artist: cleanChannelName(channelTitle),
  };
}

export function detectMoodTags(input: {
  title: string;
  description?: string;
  ytTags?: string[];
  channelTitle?: string;
  queryMoodHint?: MoodTag;
}): MoodTag[] {
  const corpus = [
    input.title,
    input.description ?? '',
    (input.ytTags ?? []).join(' '),
    input.channelTitle ?? '',
  ]
    .join(' ')
    .toLowerCase();

  const matched = new Set<MoodTag>();
  if (input.queryMoodHint) {
    matched.add(input.queryMoodHint);
  }

  for (const [mood, keywords] of Object.entries(MOOD_DICTIONARIES) as Array<
    [MoodTag, string[]]
  >) {
    if (keywords.some((kw) => corpus.includes(kw))) {
      matched.add(mood);
    }
  }

  if (matched.size === 0) {
    matched.add('chill');
  }

  return Array.from(matched);
}

export function detectLanguage(input: {
  title: string;
  description?: string;
  ytTags?: string[];
  channelTitle?: string;
  queryLanguageHint?: TrackLanguage;
}): TrackLanguage {
  const corpus = [
    input.title,
    input.description ?? '',
    (input.ytTags ?? []).join(' '),
    input.channelTitle ?? '',
  ]
    .join(' ')
    .toLowerCase();

  // Devanagari Unicode block
  if (/[\u0900-\u097F]/.test(corpus)) return 'hi';
  // Gurmukhi Unicode block
  if (/[\u0A00-\u0A7F]/.test(corpus)) return 'pa';
  // Gujarati Unicode block
  if (/[\u0A80-\u0AFF]/.test(corpus)) return 'gu';

  if (GUJARATI_HINTS.some((kw) => corpus.includes(kw))) return 'gu';
  if (PUNJABI_HINTS.some((kw) => corpus.includes(kw))) return 'pa';
  if (HINDI_HINTS.some((kw) => corpus.includes(kw))) return 'hi';

  if (input.queryLanguageHint) return input.queryLanguageHint;
  return 'en';
}

export function detectEnergy(input: {
  title: string;
  ytTags?: string[];
  moodTags: MoodTag[];
  durationSec: number;
}): TrackEnergy {
  const corpus = [input.title, (input.ytTags ?? []).join(' ')].join(' ').toLowerCase();

  if (
    input.moodTags.includes('workout') ||
    input.moodTags.includes('party') ||
    HIGH_ENERGY_KEYWORDS.some((kw) => corpus.includes(kw))
  ) {
    return 'high';
  }

  if (
    input.moodTags.includes('chill') ||
    input.moodTags.includes('sad') ||
    LOW_ENERGY_KEYWORDS.some((kw) => corpus.includes(kw)) ||
    input.durationSec > 340
  ) {
    return 'low';
  }

  return 'medium';
}
