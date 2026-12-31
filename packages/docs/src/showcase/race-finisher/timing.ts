/** The music has 100 beats a minute. */
export const beat = (n: number) => n * 18;
export const LENGTH = beat(26);

/** The run, from the start line to the finish. */
export const START = beat(2);
export const FINISH = beat(16);
/** The share of the distance that is behind the runner. */
export const covered = (at: number) => Math.min(1, Math.max(0, (at - START) / (FINISH - START)));
