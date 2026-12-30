import type { Caption, Composition, ReadonlySignal } from "@smoove/core";

type Words = Pick<
  Composition,
  "captions" | "transcript" | "maxWaitInSeconds" | "warmUp" | "_kmWarmUp"
>;

const constant = <T>(value: T): ReadonlySignal<T> => ({
  get: () => value,
  subscribe: () => () => {},
});

const NO_WORDS: Words = {
  captions: constant([]),
  transcript: constant(null),
  maxWaitInSeconds: 0,
  warmUp: () => Promise.resolve(),
  _kmWarmUp: () => ({ captions: null, transcript: null }),
};

/**
 * Where the player reads the words of a composition. A `src` module brings its own
 * core, and one from before 0.10.1 has none of these members.
 */
export function wordsOf(comp: Composition): Words {
  return typeof comp._kmWarmUp === "function" ? comp : NO_WORDS;
}

/** The text at a frame, or "". */
export function captionAt(captions: readonly Caption[], frame: number): string {
  return captions.find(({ from, to }) => from <= frame && frame < to)?.text ?? "";
}

/** The paragraphs for a screen reader. Without a transcript (`null`), the captions. */
export function transcriptLines(transcript: string | null, captions: readonly Caption[]): string[] {
  const lines =
    transcript?.split("\n") ?? captions.map(({ text }) => text.replace(/\s*\n\s*/g, " "));
  return lines.map((line) => line.trim()).filter(Boolean);
}
