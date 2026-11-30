import { Platform } from 'react-native';
import type { ApiError, SearchResponse, Window } from '../../backend/src/types/api';

const API_URL = (process.env.EXPO_PUBLIC_API_URL || (Platform.OS === 'android' ? 'http://10.0.2.2:3001' : 'http://localhost:3001')).replace(/\/$/, '');

export async function searchKeyword(keyword: string, window: Window, refresh = false): Promise<SearchResponse> {
  const params = new URLSearchParams({ keyword, window, ...(refresh ? { refresh: 'true' } : {}) });
  const response = await fetch(`${API_URL}/api/search?${params.toString()}`);
  let data: SearchResponse | ApiError;
  try { data = await response.json() as SearchResponse | ApiError; }
  catch { throw new Error('The server returned an unreadable response. Check that the Crest backend is running.'); }
  if (!response.ok) throw new Error((data as ApiError).error?.message ?? 'Something went wrong. Please try again.');
  return data as SearchResponse;
}
