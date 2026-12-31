/** The music has 100 beats a minute. */
export const beat = (n: number) => Math.round(n * 18);
export const LENGTH = beat(20);

/** The frame where a day comes in. */
export const dayAt = (day: number) => beat(3 + day);
export const ENDING = beat(11);
