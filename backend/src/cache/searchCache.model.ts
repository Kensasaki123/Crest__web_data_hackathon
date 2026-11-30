import mongoose, { Schema } from 'mongoose';
import type { SearchResponse } from '../types/api.js';

interface SearchCacheDocument { key: string; expiresAt: Date; response: SearchResponse }
const schema = new Schema<SearchCacheDocument>({
  key: { type: String, required: true, unique: true },
  expiresAt: { type: Date, required: true, index: { expires: 0 } },
  response: { type: Schema.Types.Mixed, required: true },
}, { timestamps: true });

export const SearchCache = mongoose.model<SearchCacheDocument>('SearchCache', schema);
