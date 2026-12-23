/** A duration under half a minute stays 1: a block that ends as it starts cannot be saved. */
export function wholeMinutes(minutes: number): number {
  return minutes > 0 ? Math.max(1, Math.round(minutes)) : Math.round(minutes);
}
