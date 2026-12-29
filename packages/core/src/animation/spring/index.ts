import { interpolate } from "../interpolate.js";
import { measureSpring } from "./measure-spring.js";
import { type SpringConfig, springCalculation } from "./spring-utils.js";

export { measureSpring } from "./measure-spring.js";
export { defaultSpringConfig, type SpringConfig } from "./spring-utils.js";

export type SpringOptions = {
  frame: number;
  fps: number;
  config?: Partial<SpringConfig>;
  /** Value at the start. Default 0. */
  from?: number;
  /** Value the spring settles on. Default 1. */
  to?: number;
  /**
   * Stretch or squeeze the spring to settle in this many frames, not counting
   * `delay`. With 0 it jumps to its end value.
   */
  durationInFrames?: number;
  /** How close to the target counts as settled. Default 0.005. See {@link measureSpring}. */
  durationRestThreshold?: number;
  /** Play the spring backwards, from `to` to `from`. */
  reverse?: boolean;
  /**
   * Frames to wait before the spring starts. It holds its first value until
   * then: `from`, or the settled end when `reverse` is set. A negative delay
   * starts the spring part of the way in. Default 0.
   */
  delay?: number;
};

/** A bad value for an error message, cut short. */
function brief(v: unknown): string {
  const text = String(v);
  return text.length > 60 ? `${text.slice(0, 60)}...` : text;
}

/**
 * Sample a physics spring at `frame`. Returns a value animating `from → to`.
 * Ported from Remotion's `spring()`. When `durationInFrames` or `reverse` is
 * set, time is remapped against the spring's natural settle time.
 */
export function spring({
  frame,
  fps,
  config = {},
  from = 0,
  to = 1,
  durationInFrames,
  durationRestThreshold,
  reverse = false,
  delay = 0,
}: SpringOptions): number {
  const elapsed = frame - delay;
  if (Number.isNaN(elapsed)) {
    throw new TypeError(
      `spring: frame and delay must be numbers (got ${brief(frame)} and ${brief(delay)})`,
    );
  }
  if (durationInFrames !== undefined && !(durationInFrames >= 0 && durationInFrames < Infinity)) {
    throw new RangeError(
      `spring: durationInFrames must be a finite number, 0 or more (got ${brief(durationInFrames)})`,
    );
  }
  if (durationInFrames === 0) {
    const [first, last] = reverse ? [to, from] : [from, to];
    return elapsed < 0 ? first : last;
  }

  const needsNatural = reverse || durationInFrames !== undefined;
  const naturalDuration = needsNatural
    ? measureSpring({ fps, config, threshold: durationRestThreshold })
    : undefined;
  if (naturalDuration === Number.POSITIVE_INFINITY) {
    throw new RangeError(
      "spring: durationRestThreshold must be more than 0 with reverse or durationInFrames",
    );
  }

  // The delay comes off first, so `reverse` and `durationInFrames` see a spring
  // that starts at 0. Held there, or a reversed one would drift while it waits.
  let frameToUse = Math.max(0, elapsed);
  if (reverse) {
    const duration = durationInFrames ?? (naturalDuration as number);
    frameToUse = duration - frameToUse;
  }

  if (durationInFrames !== undefined && naturalDuration !== undefined && naturalDuration !== 0) {
    const stretch = durationInFrames / naturalDuration;
    frameToUse = frameToUse / stretch;
  }

  const { position } = springCalculation({ fps, frame: frameToUse, config });

  if (from === 0 && to === 1) return position;
  return interpolate(position, [0, 1], [from, to]);
}
