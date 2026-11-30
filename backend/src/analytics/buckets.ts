import { WINDOWS } from '../config/constants.js';
import type { Point, Window } from '../types/api.js';

export function makeBuckets(window: Window, now = new Date()): Point[] {
  const { spanHours, bucket } = WINDOWS[window];
  const size = bucket === 'hour' ? 3_600_000 : 86_400_000;
  const end = Math.floor(now.getTime() / size) * size;
  const count = spanHours * 3_600_000 / size;
  return Array.from({ length: count }, (_, i) => ({ t: new Date(end - (count - 1 - i) * size).toISOString(), value: 0 }));
}

export function bucketPoints(raw: Point[], window: Window, now = new Date()): Point[] {
  const buckets = makeBuckets(window, now);
  const size = window === '24h' ? 3_600_000 : 86_400_000;
  const start = Date.parse(buckets[0]?.t ?? now.toISOString());
  for (const point of raw) {
    const time = Date.parse(point.t);
    if (!Number.isFinite(time) || time < start || time > now.getTime()) continue;
    const index = Math.floor((time - start) / size);
    if (buckets[index]) buckets[index].value += Math.max(0, point.value);
  }
  return buckets;
}
