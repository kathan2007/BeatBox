import mongoose, { Schema, type Document, type Types } from 'mongoose';
import type { TrackSnapshot } from '@beatbox/shared';

export const trackSnapshotSchema = new Schema<TrackSnapshot>(
  {
    title: { type: String, required: true },
    artist: { type: String, required: true },
    thumbnail: { type: String, default: '' },
    durationSec: { type: Number, default: 0 },
    moodTags: { type: [String], default: [] },
    language: { type: String, enum: ['hi', 'en', 'pa', 'gu', 'other'], default: 'hi' },
    energy: { type: String, enum: ['low', 'medium', 'high'], default: 'medium' },
  },
  { _id: false }
);

export interface PlaylistTrackSubdoc {
  trackId: string;
  addedAt: Date;
  snapshot: TrackSnapshot;
}

export interface PlaylistDocument extends Document {
  userId: Types.ObjectId;
  name: string;
  description?: string;
  isPublic: boolean;
  tracks: PlaylistTrackSubdoc[];
  createdAt: Date;
  updatedAt: Date;
}

const playlistTrackSchema = new Schema<PlaylistTrackSubdoc>(
  {
    trackId: { type: String, required: true },
    addedAt: { type: Date, default: Date.now },
    snapshot: { type: trackSnapshotSchema, required: true },
  },
  { _id: false }
);

const playlistSchema = new Schema<PlaylistDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    description: { type: String, trim: true, maxlength: 300 },
    isPublic: { type: Boolean, default: false },
    tracks: { type: [playlistTrackSchema], default: [] },
  },
  { timestamps: true }
);

playlistSchema.index({ userId: 1, updatedAt: -1 });

export const PlaylistModel = mongoose.model<PlaylistDocument>('Playlist', playlistSchema);
