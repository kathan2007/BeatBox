import mongoose, { Schema, type Document } from 'mongoose';
import type { MoodTag, TrackEnergy, TrackLanguage } from '@beatbox/shared';

export interface TrackDocument extends Document<string> {
  _id: string;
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
  fetchedAt: Date;
  lastPlayedAt?: Date;
  playCount: number;
}

const trackSchema = new Schema<TrackDocument>(
  {
    _id: { type: String, required: true },
    title: { type: String, required: true },
    cleanTitle: { type: String, required: true },
    artist: { type: String, required: true, index: true },
    channelId: { type: String, required: true },
    channelTitle: { type: String, required: true },
    thumbnail: { type: String, default: '' },
    durationSec: { type: Number, required: true },
    viewCount: { type: Number, default: 0 },
    ytTags: { type: [String], default: [] },
    moodTags: { type: [String], default: [] },
    language: {
      type: String,
      enum: ['hi', 'en', 'pa', 'gu', 'other'],
      default: 'hi',
    },
    energy: {
      type: String,
      enum: ['low', 'medium', 'high'],
      default: 'medium',
    },
    embeddable: { type: Boolean, default: true },
    playable: { type: Boolean, default: true },
    fetchedAt: { type: Date, default: Date.now },
    lastPlayedAt: { type: Date },
    playCount: { type: Number, default: 0 },
  },
  { _id: false }
);

trackSchema.index({ moodTags: 1, playable: 1, viewCount: -1 });
trackSchema.index({ artist: 1, playable: 1 });
trackSchema.index(
  {
    title: 'text',
    cleanTitle: 'text',
    artist: 'text',
    channelTitle: 'text',
    ytTags: 'text',
  },
  { language_override: 'textLangOverride' }
);

export const TrackModel = mongoose.model<TrackDocument>('Track', trackSchema);
