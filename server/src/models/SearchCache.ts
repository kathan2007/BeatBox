import mongoose, { Schema, type Document } from 'mongoose';

export interface SearchCacheDocument extends Document {
  queryKey: string;
  videoIds: string[];
  fetchedAt: Date;
}

const searchCacheSchema = new Schema<SearchCacheDocument>({
  queryKey: { type: String, required: true, unique: true },
  videoIds: { type: [String], default: [] },
  fetchedAt: { type: Date, default: Date.now },
});

// TTL 7 days
searchCacheSchema.index({ fetchedAt: 1 }, { expireAfterSeconds: 7 * 24 * 60 * 60 });

export const SearchCacheModel = mongoose.model<SearchCacheDocument>(
  'SearchCache',
  searchCacheSchema
);
