import mongoose, { Schema, type Document } from 'mongoose';

export interface CoPlayDocument extends Document {
  fromTrackId: string;
  toTrackId: string;
  weight: number;
  updatedAt: Date;
}

const coPlaySchema = new Schema<CoPlayDocument>(
  {
    fromTrackId: { type: String, required: true },
    toTrackId: { type: String, required: true },
    weight: { type: Number, default: 1, min: 0, max: 100 },
  },
  { timestamps: true }
);

coPlaySchema.index({ fromTrackId: 1, toTrackId: 1 }, { unique: true });
coPlaySchema.index({ fromTrackId: 1, weight: -1 });

export const CoPlayModel = mongoose.model<CoPlayDocument>('CoPlay', coPlaySchema);
