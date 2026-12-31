export const LENGTH = 300;

/** The music has 95 beats a minute, and lifts at this frame. */
export const LIFT = 90;
export const beat = (n: number) => Math.round(LIFT + (n * 60 * 30) / 95);
