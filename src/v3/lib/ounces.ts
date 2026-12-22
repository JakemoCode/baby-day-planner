import type { Event } from "../schemas";

/** Two decimals: typed tenths of an ounce do not sum exactly in floating point. */
export function roundOz(oz: number): number {
  return Math.round(oz * 100) / 100;
}

/**
 * The ounces a pump produced, 0 when none were recorded. The drawer writes 0 and 0 on every
 * pump save, so a stored volume alone does not mean a pump happened: count one only above 0.
 */
export function pumpedOz(e: Event): number {
  if (e.type !== "pump" || e.pumpVolumeOz === undefined) return 0;
  return e.pumpVolumeOz.left + e.pumpVolumeOz.right;
}
