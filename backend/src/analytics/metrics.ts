import { LABEL_PEAK_BAND, LABEL_VELOCITY_THRESHOLD } from '../config/constants.js';
import type { Label, PlatformMetrics, Point } from '../types/api.js';

export function calculateMetrics(points: Point[]): PlatformMetrics {
  const smoothed = points.map((_, index) => {
    const slice = points.slice(Math.max(0, index - 2), index + 1);
    return slice.reduce((sum, point) => sum + point.value, 0) / slice.length;
  });
  const velocity = points.map((point, i) => ({ t: point.t, value: i ? smoothed[i] - smoothed[i - 1] : 0 }));
  const acceleration = points.map((point, i) => ({ t: point.t, value: i > 1 ? velocity[i].value - velocity[i - 1].value : 0 }));
  const latestVelocity = velocity.at(-1)?.value ?? 0;
  const latestAcceleration = acceleration.at(-1)?.value ?? 0;
  const latest = smoothed.at(-1) ?? 0;
  const peak = Math.max(0, ...smoothed);
  let label: Label | null = null;
  if (peak - latest <= LABEL_PEAK_BAND && (Math.abs(latestVelocity) <= LABEL_VELOCITY_THRESHOLD || latestAcceleration < 0)) label = 'Peaking';
  else if (latestVelocity > LABEL_VELOCITY_THRESHOLD) label = 'Rising';
  else if (latestVelocity < -LABEL_VELOCITY_THRESHOLD) label = 'Fading';
  return { velocity, acceleration, latestVelocity, latestAcceleration, label };
}
