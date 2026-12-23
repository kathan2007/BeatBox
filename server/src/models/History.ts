import mongoose, { Schema, type Document, type Types } from 'mongoose';
import type { TrackSnapshot } from '@beatbox/shared';
import { trackSnapshotSchema } from './Playlist.js';

export interface HistoryDocument extends Document {
  userId: Types.ObjectId;
  trackId: string;
  snapshot: TrackSnapshot;
  mood?: string;
  playedAt: Date;
  listenedSec: number;
  listenedPct: number;
  completed: boolean;
  skipped: boolean;
}

const historySchema = new Schema<HistoryDocument>({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  trackId: { type: String, required: true },
  snapshot: { type: trackSnapshotSchema, required: true },
  mood: { type: String },
  playedAt: { type: Date, default: Date.now },
  listenedSec: { type: Number, required: true, min: 0 },
  listenedPct: { type: Number, default: 0, min: 0, max: 100 },
  completed: { type: Boolean, default: false },
  skipped: { type: Boolean, default: false },
});

historySchema.index({ userId: 1, playedAt: -1 });
historySchema.index({ playedAt: 1 }, { expireAfterSeconds: 180 * 24 * 60 * 60 });

export const HistoryModel = mongoose.model<HistoryDocument>('History', historySchema);
