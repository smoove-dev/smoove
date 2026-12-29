import type { FrameRange } from "./types.js";

/**
 * The first and last frame to render, both inclusive, of a composition with `total`
 * frames. Throws when `range` asks for frames that don't exist: drawing one would
 * repeat the first or last frame, and a reversed range has no frames at all.
 */
export function resolveRange(range: Partial<FrameRange> | undefined, total: number): FrameRange {
  const last = total - 1;
  const from = range?.from ?? 0;
  const to = range?.to ?? last;
  for (const [name, frame] of Object.entries({ from, to })) {
    if (!Number.isInteger(frame) || frame < 0 || frame > last) {
      throw new Error(
        `[smoove] can't render this range: \`range.${name}\` is ${frame}, but it must be a whole number from 0 to ${last}, the last frame of the composition.`,
      );
    }
  }
  if (from > to) {
    throw new Error(
      `[smoove] can't render this range: it starts at frame ${from} and ends at frame ${to}. \`range.from\` can't be after \`range.to\`.`,
    );
  }
  return { from, to };
}
