import { createSignal, type ReadonlySignal, type Signal } from "./signal.js";

/** A line of spoken text. `to` is the first frame without it. */
export type Caption = { readonly from: number; readonly to: number; readonly text: string };

/** Text by frame. Each one shows until the next, and empty text clears the screen. */
export type CaptionMap = Readonly<Record<number, string>>;

/** What a `captions` or `transcript` function gets. */
export type WarmUpInfo<P> = { props: P; fps: number; durationInFrames: number };

/** The checked keys and texts of a {@link CaptionMap}, in order. */
export type CaptionEntries = readonly (readonly [frame: number, text: string])[];

export const NO_CAPTIONS: CaptionEntries = [];
const NO_LIST: readonly Caption[] = [];

/** Checks the keys and sorts them. Throws on a bad one. */
export function parseCaptions(value: unknown): CaptionEntries {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("Composition: captions must be an object, with frames as keys.");
  }
  return Object.entries(value)
    .map(([key, text]) => {
      const frame = Number(key);
      if (!Number.isSafeInteger(frame) || frame < 0 || String(frame) !== key) {
        throw new Error(
          `Composition: "${key}" is not a frame. Caption keys are whole frame numbers, zero or more. Use Math.round() for a time you calculate.`,
        );
      }
      if (typeof text !== "string") {
        throw new Error(`Composition: the caption at frame ${key} must be text.`);
      }
      return [frame, text] as const;
    })
    .sort((a, b) => a[0] - b[0]);
}

export function parseTranscript(value: unknown): string {
  if (typeof value !== "string") throw new Error("Composition: the transcript must be text.");
  return value;
}

export function captionList(entries: CaptionEntries, durationInFrames: number): readonly Caption[] {
  return entries.flatMap(([from, text], i) => {
    if (from >= durationInFrames || text.trim() === "") return [];
    const to = Math.min(entries[i + 1]?.[0] ?? durationInFrames, durationInFrames);
    return [{ from, to, text }];
  });
}

/** The list for `entries`, made when it is read, because the duration may resolve late. */
export function captionsSignal(
  entries: ReadonlySignal<CaptionEntries>,
  duration: ReadonlySignal<number>,
): ReadonlySignal<readonly Caption[]> {
  let made: { entries: CaptionEntries; duration: number; list: readonly Caption[] } | null = null;
  const get = (): readonly Caption[] => {
    const now = entries.get();
    if (now.length === 0) return NO_LIST;
    const frames = duration.get();
    if (made?.entries !== now || made.duration !== frames) {
      made = { entries: now, duration: frames, list: captionList(now, frames) };
    }
    return made.list;
  };
  return {
    get,
    subscribe(listener) {
      const fire = () => listener(get());
      const unsubs = [entries.subscribe(fire), duration.subscribe(fire)];
      return () => {
        for (const unsub of unsubs) unsub();
      };
    },
  };
}

function sameProps(a: object, b: object): boolean {
  if (Object.is(a, b)) return true;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every(
      (key) =>
        Object.hasOwn(b, key) &&
        Object.is((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]),
    )
  );
}

type WordsOptions<T> = {
  /** For the message when the function fails. */
  name: string;
  /** What the author wrote. */
  source: unknown;
  /** The value while there is nothing. */
  empty: T;
  /** Checks what the author or the function gave. */
  parse: (value: unknown) => T;
};

/** One field of words that may be a function of the props. */
export class Words<P extends object, T> {
  readonly value: Signal<T>;
  private readonly _options: WordsOptions<T>;
  private _run = 0;
  private _ranFor: P | null = null;
  private _running: Promise<void> | null = null;
  private _destroyed = false;

  /** Throws when fixed words are wrong. */
  constructor(options: WordsOptions<T>) {
    const { source, empty, parse } = options;
    this._options = options;
    const fixed = source !== undefined && typeof source !== "function";
    this.value = createSignal(fixed ? parse(source) : empty);
  }

  get isWritten(): boolean {
    return this._options.source !== undefined;
  }

  /**
   * Runs the function, unless it ran for the same props. `null`: nothing runs. The
   * promise rejects when the function failed, and then the next call runs it again.
   */
  warmUp(props: P, info: () => WarmUpInfo<P>): Promise<void> | null {
    const { source, parse } = this._options;
    if (typeof source !== "function" || this._destroyed) return null;
    if (this._ranFor && sameProps(this._ranFor, props)) return this._running;
    this._ranFor = props;
    const run = ++this._run;
    const isNewest = () => run === this._run && !this._destroyed;

    const fail = (error: unknown): void => {
      if (!isNewest()) return;
      this._ranFor = null;
      this._running = null;
      this.value.set(this._options.empty);
      console.error(`[smoove] the composition's ${this._options.name} function failed:`, error);
      throw error;
    };
    const finish = (result: unknown): void => {
      if (!isNewest()) return;
      const value = parse(result);
      this._running = null;
      this.value.set(value);
    };

    let result: unknown;
    try {
      result = source(info());
      if (!(typeof (result as PromiseLike<unknown> | null)?.then === "function")) {
        finish(result);
        return null;
      }
    } catch (error) {
      result = Promise.reject(error);
    }
    const running = Promise.resolve(result).then(finish).catch(fail);
    // The caller may not look at it, and the error is in the console already.
    running.catch(() => {});
    this._running = running;
    return running;
  }

  destroy(): void {
    this._destroyed = true;
  }
}
