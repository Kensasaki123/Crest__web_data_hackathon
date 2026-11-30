import { SearchCache } from './searchCache.model.js';
import mongoose from 'mongoose';
import type { SearchResponse, Window } from '../types/api.js';
import { CACHE_TTL_SECONDS } from '../config/constants.js';

export const cacheKey = (keyword: string, window: Window) => `v10::deduped-youtube-complete-buckets::news-articles::youtube-date-midpoint::google-light-instagram::google-news-30d::youtube-video-api::${keyword.trim().replace(/\s+/g, ' ').toLowerCase()}::${window}`;

export async function readCache(key: string): Promise<SearchResponse | null> {
  if (mongoose.connection.readyState !== 1) throw new Error('MongoDB is not connected');
  const entry = await SearchCache.findOne({ key, expiresAt: { $gt: new Date() } }).lean();
  return (entry?.response as SearchResponse | undefined) ?? null;
}

export async function writeCache(key: string, window: Window, response: SearchResponse): Promise<void> {
  if (mongoose.connection.readyState !== 1) throw new Error('MongoDB is not connected');
  const expiresAt = new Date(Date.now() + CACHE_TTL_SECONDS[window] * 1000);
  await SearchCache.findOneAndUpdate({ key }, { key, expiresAt, response }, { upsert: true, new: true });
}
