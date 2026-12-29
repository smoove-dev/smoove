import type { Region } from "../store/store.js";

/**
 * The frames of a region, both inclusive, in a composition with `total` frames. An
 * unset end is the composition's own. The stored region can lie outside: marking
 * "out" on the last frame puts it one later, and an edit can shorten the composition.
 */
export function regionFrames(region: Region, total: number): { from: number; to: number } {
  const last = Math.max(0, total - 1);
  const from = Math.min(Math.max(0, region.in ?? 0), last);
  const to = Math.min(Math.max(from, region.out ?? last), last);
  return { from, to };
}
