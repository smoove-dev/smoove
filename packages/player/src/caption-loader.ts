import type { Composition } from "@smoove/core";
import { wordsOf } from "./captions.js";

/** Captions never hold playback longer than this. */
export const MAX_CAPTION_WAIT_SECONDS = 5;
/** Props often change many times in a row, for example while someone types. */
export const PROPS_SETTLE_MS = 300;

/** Runs the functions of the composition on screen, and holds its playback for the first captions. */
export class CaptionLoader {
  private readonly _onError: (error: unknown) => void;
  private _stop: (() => void) | null = null;

  constructor(onError: (error: unknown) => void) {
    this._onError = onError;
  }

  /** The composition is on screen now. */
  start(comp: Composition): void {
    this.stop();
    const words = wordsOf(comp);
    let stopped = false;
    let settleTimer: ReturnType<typeof setTimeout> | undefined;
    let captions: Promise<void> | null = null;
    let transcript: Promise<void> | null = null;
    let endWait = (): void => {};

    const report = (error: unknown): void => {
      if (!stopped) this._onError(error);
    };
    const run = (): void => {
      settleTimer = undefined;
      const now = words._kmWarmUp();
      // The same run again has its listeners already.
      if (now.transcript !== transcript) now.transcript?.catch(report);
      transcript = now.transcript;
      if (now.captions !== captions) {
        const running = now.captions;
        const ended = (): void => {
          // Newer props need another run, and playback waits for that one.
          if (running === captions && settleTimer === undefined) endWait();
        };
        running?.catch(report).then(ended);
      }
      captions = now.captions;
      if (!captions) endWait();
    };

    run();
    const unsubscribe = comp.props.subscribe(() => {
      clearTimeout(settleTimer);
      settleTimer = setTimeout(run, PROPS_SETTLE_MS);
    });

    const seconds = Math.min(MAX_CAPTION_WAIT_SECONDS, words.maxWaitInSeconds);
    if (captions && seconds > 0 && !comp.isPlaying.get()) {
      const first = new Promise<void>((resolve) => {
        endWait = resolve;
      });
      void comp
        .registerAsset(first, {
          label: "captions",
          hidesScene: false,
          maxWaitInSeconds: seconds,
        })
        .then((inTime) => {
          // A destroyed composition ends its waits too, and goes back to idle.
          if (inTime || comp.buffer.get() === "idle") return;
          report(
            new Error(
              `[smoove] the captions took longer than ${seconds} seconds, so playback started without them`,
            ),
          );
        });
    }

    this._stop = () => {
      stopped = true;
      clearTimeout(settleTimer);
      unsubscribe();
      endWait();
    };
  }

  /** It isn't any more. */
  stop(): void {
    this._stop?.();
    this._stop = null;
  }
}
