import type { Point } from '../types/api.js';

export function normalize(points: Point[]): Point[] {
  const peak = Math.max(0, ...points.map((point) => point.value));
  return points.map(({ t, value }) => ({ t, value: peak ? Math.round((value / peak) * 10000) / 100 : 0 }));
}
