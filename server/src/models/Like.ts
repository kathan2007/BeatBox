import mongoose, { Schema, type Document, type Types } from 'mongoose';
import type { TrackSnapshot } from '@beatbox/shared';
import { trackSnapshotSchema } from './Playlist.js';

export interface LikeDocument extends Document {
  userId: Types.ObjectId;
  trackId: string;
  snapshot: TrackSnapshot;
  likedAt: Date;
}

const likeSchema = new Schema<LikeDocument>({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  trackId: { type: String, required: true },
  snapshot: { type: trackSnapshotSchema, required: true },
  likedAt: { type: Date, default: Date.now },
});

likeSchema.index({ userId: 1, trackId: 1 }, { unique: true });
likeSchema.index({ userId: 1, likedAt: -1 });

export const LikeModel = mongoose.model<LikeDocument>('Like', likeSchema);
