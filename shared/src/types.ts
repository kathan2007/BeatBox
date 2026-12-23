export type MoodTag =
  | 'romantic'
  | 'workout'
  | 'sad'
  | 'party'
  | 'chill'
  | 'devotional'
  | 'motivational';

export type TrackLanguage = 'hi' | 'en' | 'pa' | 'gu' | 'other';
export type TrackEnergy = 'low' | 'medium' | 'high';

export interface Track {
  id: string; // YouTube videoId
  title: string;
  cleanTitle: string;
  artist: string;
  channelId: string;
  channelTitle: string;
  thumbnail: string;
  durationSec: number;
  viewCount: number;
  ytTags: string[];
  moodTags: MoodTag[];
  language: TrackLanguage;
  energy: TrackEnergy;
  embeddable: boolean;
  playable: boolean;
  youtubeUrl: string;
  isAuto?: boolean;
  reason?: string;
}

export interface TrackSnapshot {
  title: string;
  artist: string;
  thumbnail: string;
  durationSec: number;
  moodTags?: MoodTag[];
  language?: TrackLanguage;
  energy?: TrackEnergy;
}

export interface SearchResponse {
  tracks: Track[];
  degraded: boolean;
  nextCursor?: string;
}

export interface TrackListResponse {
  tracks: Track[];
  degraded?: boolean;
}

export type ThemePreference = 'dark' | 'auto';

export interface UserSettings {
  autoContinue: boolean;
  theme: ThemePreference;
  preferredLanguages: TrackLanguage[];
  showWhyThisSong: boolean;
}

export interface User {
  id: string;
  email: string;
  displayName: string;
  settings: UserSettings;
  onboardingDone: boolean;
  createdAt: string;
}

export interface AuthResponse {
  user: User;
  accessToken: string;
}

export interface PlaylistTrackItem {
  trackId: string;
  addedAt: string;
  snapshot: TrackSnapshot;
}

export interface Playlist {
  id: string;
  userId: string;
  name: string;
  description?: string;
  isPublic: boolean;
  tracks: PlaylistTrackItem[];
  createdAt: string;
  updatedAt: string;
}

export interface LikedTrack {
  trackId: string;
  snapshot: TrackSnapshot;
  likedAt: string;
}

export interface HistoryEntry {
  id: string;
  trackId: string;
  snapshot: TrackSnapshot;
  mood?: string;
  playedAt: string;
  listenedSec: number;
  listenedPct: number;
  completed: boolean;
  skipped: boolean;
}

export interface LibraryExportData {
  version: 1;
  exportedAt: string;
  likes: Array<{ trackId: string; snapshot: TrackSnapshot; likedAt: string }>;
  playlists: Array<{
    name: string;
    description?: string;
    isPublic: boolean;
    tracks: Array<{ trackId: string; snapshot: TrackSnapshot; addedAt: string }>;
  }>;
  history?: Array<{
    trackId: string;
    snapshot: TrackSnapshot;
    mood?: string;
    playedAt: string;
    listenedSec: number;
    listenedPct: number;
    completed: boolean;
    skipped: boolean;
  }>;
}

export interface RecommendationSection {
  id: string;
  title: string;
  subtitle?: string;
  tracks: Track[];
}

export interface RecommendationsHomeResponse {
  sections: RecommendationSection[];
  coldStart: boolean;
  degraded?: boolean;
}

export interface TasteProfileSummary {
  artists: Record<string, number>;
  tags: Record<string, number>;
  languages: Record<string, number>;
  updatedAt: string;
}

export interface ApiSuccessResponse<T> {
  data: T;
}

export interface ApiErrorDetail {
  code: string;
  message: string;
}

export interface ApiErrorResponse {
  error: ApiErrorDetail;
}
