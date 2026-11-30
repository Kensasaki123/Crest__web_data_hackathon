import type { ApiError, SearchResponse, Window } from '../../../backend/src/types/api';

const API_URL = (import.meta.env.VITE_API_URL ?? 'https://crest-web-data-hackathon.onrender.com').replace(/\/$/, '');

export async function searchKeyword(keyword: string, window: Window, refresh = false): Promise<SearchResponse> {
  const query = new URLSearchParams({ keyword, window, ...(refresh ? { refresh: 'true' } : {}) });
  const response = await fetch(`${API_URL}/api/search?${query}`);
  const data = await response.json() as SearchResponse | ApiError;
  if (!response.ok) throw new Error((data as ApiError).error?.message ?? 'Something went wrong. Please try again.');
  return data as SearchResponse;
}
