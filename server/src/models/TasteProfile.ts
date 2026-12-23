import mongoose, { Schema, type Document, type Types } from 'mongoose';

export interface TasteProfileDocument extends Document {
  userId: Types.ObjectId;
  artists: Record<string, number>;
  tags: Record<string, number>;
  languages: Record<string, number>;
  lastDecayAt: Date;
  updatedAt: Date;
  createdAt: Date;
}

const tasteProfileSchema = new Schema<TasteProfileDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    artists: { type: Schema.Types.Mixed, default: {} },
    tags: { type: Schema.Types.Mixed, default: {} },
    languages: { type: Schema.Types.Mixed, default: {} },
    lastDecayAt: { type: Date, default: Date.now },
  },
  { timestamps: true, minimize: false }
);

export const TasteProfileModel = mongoose.model<TasteProfileDocument>(
  'TasteProfile',
  tasteProfileSchema
);
