import Konva from "../konva.js";
import { MEDIA_MARK } from "../markers.js";
import type { AudioAsset } from "../media/audio/asset.js";
import { type AudioChannel, AudioMixer } from "../media/audio/mixer.js";
import {
  type Caption,
  type CaptionEntries,
  type CaptionMap,
  captionsSignal,
  NO_CAPTIONS,
  parseCaptions,
  parseTranscript,
  type WarmUpInfo,
  Words,
} from "./captions.js";
import { clearCanvas } from "./clear-canvas.js";
import { createEmitter, type Emitter } from "./emitter.js";
import { detectEnvironment, type Environment, type EnvironmentMode } from "./environment.js";
import { type FrameAnchor, type Marker, resolveFrameAnchor } from "./marker.js";
import { Sequence, type SequenceProvider } from "./sequence.js";
import { createSignal, derived, type ReadonlySignal, type Signal } from "./signal.js";
import { structureVersion } from "./structure.js";
import { type QuerySelector, runQuery } from "./timeline.js";

/** A SequenceProvider duck-types on a `sequences()` method (Konva layers lack one). */
function isSequenceProvider(x: Konva.Layer | SequenceProvider): x is SequenceProvider {
  return typeof (x as Partial<SequenceProvider>).sequences === "function";
}

export type CompositionOptions<P extends Record<string, unknown> = Record<string, unknown>> =
  Konva.StageConfig & {
    id: string;
    fps: number;
    /**
     * Total frames, or a `Marker`/`MarkerPoint` (e.g. `outro.end`) resolved
     * lazily on first read — so a comp can end where its last planned beat
     * ends, and retiming the plan retimes the comp.
     */
    durationInFrames: FrameAnchor;
    loop?: boolean;
    /** Initial props handed to the scene. Read live with `comp.props.get()` in
        updaters; pushed to with `comp.setProps()` by a player or the studio. */
    props?: P;
    /** Force the runtime environment. Defaults to ambient detection (see `detectEnvironment`). */
    mode?: EnvironmentMode;
    /**
     * The longest one file can hold back `play()`, in seconds. After that,
     * playback starts without it, and it appears when it arrives. Defaults to 10.
     * `0` never waits and `Infinity` has no limit. Rendering offline ignores it.
     */
    maxWaitInSeconds?: number;
    /**
     * The beats this composition was planned with: the object `plan()`
     * returned. The engine doesn't read it. It's there so tools (the studio,
     * the agent's contact sheet and timeline) can name and find each beat.
     */
    plan?: CompositionPlan;
    /**
     * What the video says, for a screen reader: its message, not every word on
     * screen. A player offers it at any time. `""` says there is nothing to read.
     * A function gets the props, and runs on {@link Composition.warmUp}.
     */
    transcript?: string | ((info: WarmUpInfo<P>) => string | Promise<string>);
    /**
     * Spoken words by frame, such as `{ 0: "Hello", 60: "" }`. Each one shows
     * until the next, and empty text clears the screen. A player shows them over
     * the video, so leave out words that the video draws itself. A function gets
     * the props, and runs on {@link Composition.warmUp}.
     */
    captions?: CaptionMap | ((info: WarmUpInfo<P>) => CaptionMap | Promise<CaptionMap>);
  };

/** A composition's beats by name, as `plan()` returns them. */
export type CompositionPlan = Readonly<Record<string, Marker>>;

export type CompositionEvent = {
  frame: number;
  durationInFrames: number;
};

/**
 * Asset-buffering state. `"idle"` — nothing pending; `"buffering"` — one or more
 * assets (fonts, images, …) are still loading; `"ready"` — nothing registered so
 * far holds playback any more. Observe it to show a spinner; `play()` honors it.
 */
export type BufferState = "idle" | "buffering" | "ready";

/** How {@link Composition.registerAsset} waits. */
export type AssetOptions = {
  /** Names it in the warning when the wait runs out. */
  label?: string;
  /** Show nothing until it is done, as fonts do. Defaults to `true`. */
  hidesScene?: boolean;
  /** Replaces the composition's `maxWaitInSeconds` for this wait. */
  maxWaitInSeconds?: number;
};

/** An outstanding {@link Composition.registerAsset}. */
type PendingAsset = { hidesScene: boolean; end: (inTime: boolean) => void };

const DEFAULT_MAX_WAIT_SECONDS = 10;
/** The longest delay `setTimeout` takes. A longer one would fire at once. */
const MAX_TIMEOUT_MS = 2 ** 31 - 1;

/** A node that makes playback wait for what it loads (e.g. {@link Font}). */
type RegisterableNode = Konva.Node & {
  // biome-ignore lint/suspicious/noExplicitAny: props-shape-agnostic, like the CompositionMarker.
  _kmRegister?: (comp: Composition<any>) => void;
};

/** A media node (Video/Audio) that can release + re-acquire its background source. */
type MediaLifecycleNode = Konva.Node & {
  _kmSuspend?: () => void;
  _kmResume?: () => void;
};

export type CompositionEventMap = {
  play: CompositionEvent;
  stop: CompositionEvent;
  time: CompositionEvent;
};

export type CompositionEventName = keyof CompositionEventMap;

const COMP_EVENTS: ReadonlySet<string> = new Set(["play", "stop", "time"]);
const isCompositionEvent = (e: string): e is CompositionEventName => COMP_EVENTS.has(e);

const raf: ((cb: (now: number) => void) => number) | null =
  typeof globalThis.requestAnimationFrame === "function"
    ? globalThis.requestAnimationFrame.bind(globalThis)
    : null;
const caf: ((id: number) => void) | null =
  typeof globalThis.cancelAnimationFrame === "function"
    ? globalThis.cancelAnimationFrame.bind(globalThis)
    : null;
const wallNow = (): number =>
  typeof globalThis.performance?.now === "function" ? globalThis.performance.now() : Date.now();

// biome-ignore lint/suspicious/noExplicitAny: the marker is props-shape-agnostic; P is invariant via setProps.
type CompositionMarker = { __SmooveComposition?: Composition<any> };

export function getComposition(stage: Konva.Stage): Composition | null {
  return (stage as Konva.Stage & CompositionMarker).__SmooveComposition ?? null;
}

export class Composition<
  P extends Record<string, unknown> = Record<string, unknown>,
> extends Konva.Stage {
  readonly fps: number;
  readonly environment: Environment;
  private _plan: CompositionPlan | null;
  /** Composition-level audio bus — master volume/mute scaling every Video and Audio. */
  readonly mixer = new AudioMixer();
  readonly frame: ReadonlySignal<number>;
  readonly isPlaying: ReadonlySignal<boolean>;
  readonly durationInFrames: ReadonlySignal<number>;
  readonly isStopped: ReadonlySignal<boolean>;
  readonly isPaused: ReadonlySignal<boolean>;
  readonly loop: ReadonlySignal<boolean>;
  /** Playback speed multiplier. 1 = realtime; negative plays in reverse. */
  readonly playbackRate: ReadonlySignal<number>;
  /** Live props the scene reads. Pushed to with {@link setProps} by a player or
      the studio form; updaters read it via `comp.props.get()`. */
  readonly props: ReadonlySignal<P>;
  /** Asset-buffering state — `"idle"` | `"buffering"` | `"ready"`. See {@link registerAsset}. */
  readonly buffer: ReadonlySignal<BufferState>;
  /** Convenience: `buffer.get() === "buffering"`. */
  readonly isBuffering: ReadonlySignal<boolean>;
  /** `true` while a `play()` waits for assets. `pause()` cancels it. */
  readonly isPlayPending: ReadonlySignal<boolean>;
  /** The captions in order. Empty when there are none, or while a function still runs. */
  readonly captions: ReadonlySignal<readonly Caption[]>;
  /**
   * What the video says. `null` when there is none, or while a function still
   * runs. `""` says there is nothing to read.
   */
  readonly transcript: ReadonlySignal<string | null>;
  /** The longest one file can hold back `play()`, from the option of the same name. */
  readonly maxWaitInSeconds: number;

  private readonly _frame: Signal<number>;
  private readonly _props: Signal<P>;
  private readonly _isPlaying: Signal<boolean>;
  private readonly _durationInFrames: Signal<number>;
  private readonly _loop: Signal<boolean>;
  private readonly _playbackRate: Signal<number>;
  private readonly _buffer: Signal<BufferState>;
  private readonly _emitter: Emitter<CompositionEventMap>;

  // Anchor-valued duration pending lazy resolution on first read (see the
  // durationInFrames wiring in the constructor). Null once resolved.
  private _durationAnchor: FrameAnchor | null = null;

  private _rafId: number | null = null;
  private _startWallMs = 0;
  private _startFrame = 0;
  // Background work released by suspend() until resume() re-acquires it.
  private _suspended = false;

  // Asset-buffering gate (the preview analogue of the delayRender render gate):
  // outstanding asset loads that should be ready before playback advances.
  private readonly _assets = new Set<PendingAsset>();
  private readonly _captions: Words<P, CaptionEntries>;
  private readonly _transcript: Words<P, string | null>;
  private _readyWaiters: Array<() => void> = [];
  // Set when play() is called while buffering — playback starts on buffer ready.
  private readonly _playPending = createSignal(false);
  private _destroyed = false;

  // delayRender/continueRender gate — outstanding async work that must complete
  // before a rendered frame is captured (Remotion's delayRender model).
  private readonly _renderHandles = new Set<number>();
  private _nextHandle = 0;
  // Collects the handles that belong to the frame which is drawn right now.
  private _frameHandles: Set<number> | null = null;
  // Handles that ended in an error, kept until the frame they hold is done.
  private readonly _renderErrors = new Map<number, unknown>();
  private _renderWaiters: Array<(errors: ReadonlyMap<number, unknown>) => void> = [];

  // Audio samples collected during offline rendering (one per Audio per frame),
  // for an external audio-mux pass. Empty during preview.
  private _audioAssets: AudioAsset[] = [];

  // Reused scratch canvas for captureCanvas() — avoids a per-frame skia Canvas
  // allocation (native memory V8's GC can't see) during long renders.
  private _captureCanvas: HTMLCanvasElement | null = null;

  /** Structure version at the last applied frame — see the dedupe guard in {@link setFrame}. */
  private _lastAppliedStructure = -1;

  // query()/queryOne() results per selector, valid while the structure
  // version stands still (see structure.ts).
  private readonly _queryCache = new Map<string, { v: number; res: Konva.Node[] }>();

  constructor(opts: CompositionOptions<P>) {
    if (!opts.id) throw new Error("Composition: id is required");
    if (!Number.isFinite(opts.fps) || opts.fps <= 0) {
      throw new Error("Composition: fps must be a positive number");
    }
    if (
      typeof opts.durationInFrames === "number" &&
      (!Number.isInteger(opts.durationInFrames) || opts.durationInFrames <= 0)
    ) {
      throw new Error("Composition: durationInFrames must be a positive integer");
    }

    const { fps, durationInFrames, loop = false, props, mode, plan, ...rest } = opts;
    const {
      maxWaitInSeconds = DEFAULT_MAX_WAIT_SECONDS,
      captions: captionsSource,
      transcript: transcriptSource,
      ...stageOpts
    } = rest;
    if (!(maxWaitInSeconds >= 0)) {
      throw new Error("Composition: maxWaitInSeconds must be zero or more");
    }
    // Before super(), where Konva registers the stage: wrong words throw.
    const captions = new Words<P, CaptionEntries>({
      name: "captions",
      source: captionsSource,
      empty: NO_CAPTIONS,
      parse: parseCaptions,
    });
    const transcript = new Words<P, string | null>({
      name: "transcript",
      source: transcriptSource,
      empty: null,
      parse: parseTranscript,
    });
    // Konva requires a container element. In the browser, fall back to a
    // detached <div> when none is given, so a Composition can be constructed
    // up-front and mounted later via `setContainer` (e.g. handed to a player).
    // In non-browser runtimes (server rendering) there's no DOM, so leave it
    // unset — frames are driven with `setFrame`/`renderFrame`, not a canvas.
    if (stageOpts.container == null && typeof document !== "undefined") {
      stageOpts.container = document.createElement("div");
    }
    super(stageOpts);

    const marker = this as Konva.Stage & CompositionMarker;
    if (marker.__SmooveComposition) {
      throw new Error("A Composition is already attached to this Stage.");
    }
    marker.__SmooveComposition = this;

    this.fps = fps;
    this.maxWaitInSeconds = maxWaitInSeconds;
    this.environment = detectEnvironment(mode);
    this._plan = plan ? Object.freeze({ ...plan }) : null;

    this._frame = createSignal(0);
    this._isPlaying = createSignal(false);
    if (typeof durationInFrames === "number") {
      this._durationInFrames = createSignal(durationInFrames);
    } else {
      // Resolved lazily on first read: the anchor may depend on a Series added
      // after construction. Markers are immutable, so the first resolution is
      // cached into the signal and never re-run.
      this._durationInFrames = createSignal(0);
      this._durationAnchor = durationInFrames;
    }
    this._loop = createSignal(loop);
    this._playbackRate = createSignal(1);
    this._props = createSignal<P>(props ?? ({} as P));
    this._buffer = createSignal<BufferState>("idle");

    this.frame = this._frame;
    this.isPlaying = this._isPlaying;
    this.durationInFrames = {
      get: () => {
        this._ensureDurationResolved();
        return this._durationInFrames.get();
      },
      subscribe: (listener) => this._durationInFrames.subscribe(listener),
    };
    this.loop = this._loop;
    this.playbackRate = this._playbackRate;
    this.props = this._props;
    this.buffer = this._buffer;
    this.isBuffering = derived([this._buffer], () => this._buffer.get() === "buffering");

    this.isPlayPending = this._playPending;

    this._captions = captions;
    this._transcript = transcript;
    this.captions = captionsSignal(captions.value, this.durationInFrames);
    this.transcript = transcript.value;

    this.isStopped = derived(
      [this._isPlaying, this._frame],
      () => !this._isPlaying.get() && this._frame.get() === 0,
    );
    this.isPaused = derived(
      [this._isPlaying, this._frame],
      () => !this._isPlaying.get() && this._frame.get() > 0,
    );

    this._emitter = createEmitter<CompositionEventMap>();
  }

  /** Resolve an anchor-valued duration into the signal, once. */
  private _ensureDurationResolved(): void {
    if (this._durationAnchor === null) return;
    const resolved = resolveFrameAnchor(this._durationAnchor);
    if (!Number.isInteger(resolved) || resolved <= 0) {
      throw new Error(
        `Composition: durationInFrames anchor resolved to ${resolved} — must be a positive integer`,
      );
    }
    this._durationAnchor = null;
    this._durationInFrames.set(resolved);
  }

  // biome-ignore lint/suspicious/noExplicitAny: bridges Konva's typed event API with our composition events.
  override on(evtStr: any, handler: any): any {
    if (typeof evtStr === "string" && isCompositionEvent(evtStr)) {
      return this._emitter.on(evtStr, handler);
    }
    return super.on(evtStr, handler);
  }

  // biome-ignore lint/suspicious/noExplicitAny: see on() above.
  override off(evtStr?: any, handler?: any): any {
    if (typeof evtStr === "string" && isCompositionEvent(evtStr)) {
      if (handler) this._emitter.off(evtStr, handler);
      return this;
    }
    return super.off(evtStr, handler);
  }

  override add(
    first: Konva.Layer | SequenceProvider,
    ...rest: (Konva.Layer | SequenceProvider)[]
  ): this {
    // Expand any SequenceProvider (Series / TransitionSeries) into its layers,
    // so `comp.add(series)` works as well as `comp.add(layer)`.
    const layers: Konva.Layer[] = [];
    for (const item of [first, ...rest]) {
      if (isSequenceProvider(item)) layers.push(...item.sequences());
      else layers.push(item);
    }
    if (layers.length === 0) return this;
    super.add(...(layers as [Konva.Layer, ...Konva.Layer[]]));
    const frame = this._frame.get();
    // Pass 1 — register assets first (across ALL added layers) so a Font in any
    // of them hides the scene before we paint anything. Media is registered
    // eagerly so mixer channels exist before playback (lazy fallback lives in
    // each node's _ensureDriver).
    for (const l of layers) {
      if (l instanceof Sequence) {
        for (const v of l.find((n: Konva.Node) => n.getAttr(MEDIA_MARK) === true)) {
          this.mixer.register(v as unknown as AudioChannel);
        }
      }
    }
    this._registerAssets();
    // Pass 2 — paint the current frame, unless a font hides the scene: leave the
    // sequences hidden (transparent) until it loads. registerAsset paints the
    // first frame then.
    if (!this._isSceneHidden()) {
      for (const l of layers) {
        if (l instanceof Sequence) l._apply(frame, true);
      }
    }
    return this;
  }

  play(): void {
    if (!raf || !caf) {
      throw new Error(
        "Composition.play() requires requestAnimationFrame. In non-browser environments, drive playback with setFrame() instead.",
      );
    }
    if (this._isPlaying.get()) return;
    this._registerAssets();
    // Buffer-aware: if assets are still loading, defer the clock and resume
    // automatically once buffering completes (see registerAsset).
    if (this._buffer.get() === "buffering") {
      this._playPending.set(true);
      return;
    }
    this._startClock();
  }

  private _startClock(): void {
    this._isPlaying.set(true);
    this._playPending.set(false);
    this._startFrame = this._frame.get();
    this._startWallMs = wallNow();

    this._applyFrame(this._frame.get(), false);
    this._emitter.emit("play", this._event());
    this._scheduleTick();
  }

  override destroy(): this {
    this._destroyed = true;
    this._captions.destroy();
    this._transcript.destroy();
    this._playPending.set(false);
    this._cancelTick();
    this._isPlaying.set(false);
    for (const asset of [...this._assets]) asset.end(false);
    return super.destroy();
  }

  pause(): void {
    this._playPending.set(false);
    if (!this._isPlaying.get()) return;
    this._cancelTick();
    this._isPlaying.set(false);
  }

  /** `true` between {@link suspend} and {@link resume}. */
  /** The beats passed as the `plan` option or to {@link setPlan}, or null. */
  get plan(): CompositionPlan | null {
    return this._plan;
  }

  /**
   * Register the beats after construction, for markers that need the
   * composition first (a `TransitionSeries`'s `series.marker(name)`). Same as
   * the `plan` option; the engine doesn't read it.
   */
  setPlan(plan: CompositionPlan | null): this {
    this._plan = plan ? Object.freeze({ ...plan }) : null;
    return this;
  }

  get isSuspended(): boolean {
    return this._suspended;
  }

  /**
   * Release background work — halt the clock and tell every media node to drop
   * its source, so a composition that isn't being shown (e.g. a `<smoove-player>`
   * removed from the DOM) stops downloading/decoding video and audio. This does
   * NOT tear the composition down: the scene graph stays intact and {@link resume}
   * re-acquires the sources. No-op if already suspended.
   */
  suspend(): void {
    if (this._suspended) return;
    this._suspended = true;
    this._playPending.set(false);
    this._cancelTick();
    if (this._isPlaying.get()) this._isPlaying.set(false);
    this._forEachMedia((n) => n._kmSuspend?.());
  }

  /**
   * Undo {@link suspend}: re-acquire the media sources released while suspended
   * (they re-download and redraw once ready) and repaint the current frame.
   * No-op if not suspended.
   */
  resume(): void {
    if (!this._suspended) return;
    this._suspended = false;
    this._forEachMedia((n) => n._kmResume?.());
    this._registerAssets();
    // force: sources were dropped, so the same frame must be re-applied.
    this._applyFrame(this._frame.get(), false, true);
  }

  /** Walk every media node (Video/Audio) across all sequences. */
  private _forEachMedia(cb: (n: MediaLifecycleNode) => void): void {
    for (const child of this.getChildren()) {
      if (child instanceof Sequence) {
        for (const n of child.find((x: Konva.Node) => x.getAttr(MEDIA_MARK) === true)) {
          cb(n as MediaLifecycleNode);
        }
      }
    }
  }

  stop(): void {
    this._playPending.set(false);
    this._cancelTick();
    if (this._isPlaying.get()) this._isPlaying.set(false);
    this._frame.set(0);
    this._applyFrame(0, false);
    this._emitter.emit("stop", this._event());
  }

  setLoop(value: boolean): void {
    this._loop.set(value);
  }

  /**
   * Set the playback speed multiplier. `1` is realtime; `2` is double speed;
   * negative values play in reverse. Clamped to `[-10, 10]`; `0` throws (it
   * would freeze the clock). Changing the rate mid-playback resyncs the clock
   * so the new speed takes effect from the current frame onward.
   */
  setPlaybackRate(rate: number): void {
    if (!Number.isFinite(rate) || rate === 0) {
      throw new Error("Composition.setPlaybackRate(): rate must be a non-zero finite number");
    }
    const clamped = Math.max(-10, Math.min(10, rate));
    if (clamped === this._playbackRate.get()) return;
    this._playbackRate.set(clamped);
    if (this._isPlaying.get()) {
      this._startFrame = this._frame.get();
      this._startWallMs = wallNow();
    }
  }

  setFrame(target: number): void {
    const clamped = Math.max(0, Math.min(this.durationInFrames.get() - 1, Math.floor(target)));
    // A composition starts life on frame 0, so `setFrame(0)` would dedupe
    // against the initial value and apply nothing — leaving frame 0
    // un-laid-out for the first paint or a headless still capture. Structure is
    // therefore part of the dedupe key: anything added since the last apply
    // makes this frame worth re-applying even though the number is unchanged.
    if (clamped === this._frame.get() && structureVersion() === this._lastAppliedStructure) return;
    this._frame.set(clamped);
    if (this._isPlaying.get()) {
      this._startFrame = clamped;
      this._startWallMs = wallNow();
    }
    this._applyFrame(clamped, true);
  }

  /**
   * Re-apply the **current** frame to every sequence without advancing the
   * playhead — the engine's "re-render" hook. Call this after mutating external
   * state that updaters read (e.g. live-edited props) so the change shows
   * immediately while paused. Updaters re-run, `Flex`/`Block` re-layout, and
   * active sequences `batchDraw` — exactly like a normal tick at the same frame.
   */
  refresh(): void {
    this._registerAssets();
    // force: props/external state may have changed at the same frame, so the
    // sequence dedupe must not skip this re-apply.
    this._applyFrame(this._frame.get(), false, true);
  }

  /**
   * Replace the live props and re-render the current frame. Any holder — a bare
   * `<smoove-player>` or the studio form — drives the scene by calling this; the
   * `createSignal` `Object.is` guard skips a redundant refresh when nothing
   * changed. Pass an updater to derive the next value from the previous one.
   */
  setProps(next: P | ((prev: P) => P)): void {
    const value = typeof next === "function" ? (next as (prev: P) => P)(this._props.get()) : next;
    if (Object.is(value, this._props.get())) return;
    this._props.set(value);
    this.refresh();
  }

  /**
   * Run the `captions` and `transcript` functions for the current props. Each runs
   * once for the same props. A player calls this by itself; call it earlier to have
   * the words ready. A function that fails is logged and runs again on the next
   * call, so this never rejects. Playback doesn't wait for it, and exports don't run it.
   */
  async warmUp(): Promise<void> {
    const { captions, transcript } = this._kmWarmUp();
    await Promise.allSettled([captions, transcript]);
  }

  /**
   * @internal The same, for the player. `null`: nothing runs. A promise rejects when
   * its function failed, and resolves when a newer run replaced it.
   */
  _kmWarmUp(): { captions: Promise<void> | null; transcript: Promise<void> | null } {
    const props = this._props.get();
    const info = (): WarmUpInfo<P> => ({
      props,
      fps: this.fps,
      durationInFrames: this.durationInFrames.get(),
    });
    return {
      captions: this._captions.warmUp(props, info),
      transcript: this._transcript.warmUp(props, info),
    };
  }

  /** @internal Whether the author wrote either field, also as a function. */
  get _kmHasWords(): boolean {
    return this._captions.isWritten || this._transcript.isWritten;
  }

  /**
   * Make `play()` wait for something that loads, such as a {@link Font} or an
   * `Image`. While any of it is pending, {@link buffer} is `"buffering"`; after
   * that it is `"ready"`, {@link whenReady} resolves, and a `play()` that waited
   * starts. Work that fails counts as done: it should log its own error.
   *
   * No wait lasts longer than `maxWaitInSeconds`. The returned promise gives
   * `true` when the work ended by itself, and `false` when the wait ran out or the
   * composition was destroyed.
   *
   * This is for playback; offline rendering uses the per-frame
   * {@link delayRender}/{@link renderFrame} gate instead.
   */
  registerAsset(load: Promise<unknown>, options: string | AssetOptions = {}): Promise<boolean> {
    const {
      label = "an asset",
      hidesScene = true,
      maxWaitInSeconds = this.maxWaitInSeconds,
    } = typeof options === "string" ? { label: options } : options;
    return new Promise<boolean>((resolve) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const asset: PendingAsset = {
        hidesScene,
        end: (inTime) => {
          clearTimeout(timer);
          resolve(inTime);
          if (this._assets.delete(asset)) this._assetEnded(asset);
        },
      };
      const settled = (): void => {
        // It arrived after its wait ran out, and may change what the frame shows.
        const late = !this._assets.has(asset);
        asset.end(true);
        if (late && !this._destroyed) this._applyFrame(this._frame.get(), false, true);
      };
      load.then(settled, settled);
      if (maxWaitInSeconds <= 0 || this._destroyed) {
        resolve(false);
        return;
      }
      const ms = maxWaitInSeconds * 1000;
      if (ms <= MAX_TIMEOUT_MS) {
        timer = setTimeout(() => {
          console.warn(
            `[smoove] stopped waiting for ${label} after ${maxWaitInSeconds} seconds. It will appear when it arrives.`,
          );
          asset.end(false);
        }, ms);
      }
      const wasHidden = this._isSceneHidden();
      this._assets.add(asset);
      // No frame is shown over fonts that aren't loaded yet.
      if (hidesScene && !wasHidden) this._hideAllSequences();
      this._buffer.set("buffering");
    });
  }

  private _assetEnded(asset: PendingAsset): void {
    const showsScene = asset.hidesScene && !this._isSceneHidden();
    try {
      if (!this._destroyed && (showsScene || this._assets.size === 0)) {
        // force: what loaded may change the frame, even though its number is the same.
        this._applyFrame(this._frame.get(), false, true);
      }
    } finally {
      // Also when the scene throws, or it would seem to load forever.
      this._endWait();
    }
  }

  private _endWait(): void {
    // Drawing the frame may have found more to wait for.
    if (this._assets.size > 0) return;
    this._buffer.set(this._destroyed ? "idle" : "ready");
    // And so may a listener.
    if (this._assets.size > 0) return;
    const waiters = this._readyWaiters;
    this._readyWaiters = [];
    for (const resolve of waiters) resolve();
    if (this._playPending.get() && !this._isPlaying.get()) this._startClock();
  }

  /** Let every node that loads something hold playback, wherever it is on the timeline. */
  private _registerAssets(): void {
    for (const child of this.getChildren()) {
      if (!(child instanceof Sequence)) continue;
      for (const n of child.find((x: RegisterableNode) => typeof x._kmRegister === "function")) {
        (n as RegisterableNode)._kmRegister?.(this);
      }
    }
  }

  private _isSceneHidden(): boolean {
    for (const asset of this._assets) if (asset.hidesScene) return true;
    return false;
  }

  /**
   * Resolves once nothing holds playback any more: immediately if nothing is
   * loading, and also when the composition is destroyed. Never rejects.
   */
  whenReady(): Promise<void> {
    this._registerAssets();
    if (this._assets.size === 0) return Promise.resolve();
    return new Promise<void>((resolve) => {
      this._readyWaiters.push(resolve);
    });
  }

  /**
   * Register an outstanding async task that must finish before the current
   * frame is considered fully rendered — Remotion's `delayRender`. Returns a
   * handle to clear with {@link continueRender}.
   */
  delayRender(_label?: string): number {
    const handle = this._nextHandle++;
    this._renderHandles.add(handle);
    return handle;
  }

  /** Clear a {@link delayRender} handle; resolves `renderFrame()` once all clear. */
  continueRender(handle: number): void {
    if (!this._renderHandles.delete(handle)) return;
    if (this._renderHandles.size === 0) {
      const waiters = this._renderWaiters;
      this._renderWaiters = [];
      const errors = new Map(this._renderErrors);
      this._renderErrors.clear();
      for (const resolve of waiters) resolve(errors);
    }
  }

  /**
   * @internal {@link delayRender} for something that every frame which needs it waits
   * for with a handle of its own, such as an image or a video. So the frame that is
   * drawn now can release this one when nobody wants that frame any more.
   */
  _kmDelayFrame(label: string): number {
    const handle = this.delayRender(label);
    this._frameHandles?.add(handle);
    return handle;
  }

  /** @internal Clear a {@link delayRender} handle and make its `renderFrame()` reject. */
  _kmFailRender(handle: number, error: unknown): void {
    if (!this._renderHandles.has(handle)) return;
    this._renderErrors.set(handle, error);
    this.continueRender(handle);
  }

  /**
   * Apply a frame and wait until all {@link delayRender} handles registered
   * during that application clear, then lay out again what changed size
   * meanwhile. Updaters run once, before the wait. Rejects when the frame can't
   * be drawn, for example because a video on it failed to load. This is the
   * offline / server render entrypoint — e.g. `for (f) { await comp.renderFrame(f); capture(); }`.
   */
  async renderFrame(target: number): Promise<void> {
    return this._kmStartFrame(target).done;
  }

  /**
   * @internal {@link renderFrame} for a caller that may stop wanting the frame.
   * `giveUp` releases its {@link _kmDelayFrame} handles and forgets their errors, so they
   * don't hold or fail the frames of other renders. Other handles stay: a font, say, is
   * loaded once for all frames.
   */
  _kmStartFrame(target: number): { done: Promise<void>; giveUp: () => void } {
    const handles = new Set<number>();
    this._frameHandles = handles;
    const done = this._drawFrame(target);
    this._frameHandles = null;
    const giveUp = () => {
      // All errors first: releasing a handle can end the wait of another render's frame,
      // which would then fail with an error that is still here.
      for (const handle of handles) this._renderErrors.delete(handle);
      for (const handle of handles) this.continueRender(handle);
    };
    return { done, giveUp };
  }

  private async _drawFrame(target: number): Promise<void> {
    const clamped = Math.max(0, Math.min(this.durationInFrames.get() - 1, Math.floor(target)));
    this._frame.set(clamped);
    const firstHandle = this._nextHandle;
    // force: offline render must apply every frame, even a re-rendered duplicate.
    this._applyFrame(clamped, true, true);
    if (this._renderHandles.size === 0) return;
    const errors = await new Promise<ReadonlyMap<number, unknown>>((resolve) => {
      this._renderWaiters.push(resolve);
    });
    // A handle from before this call held some other frame: not this one's error.
    for (const [handle, error] of errors) if (handle >= firstHandle) throw error;
    // An image or a font that loaded while the frame waited changed what layout
    // measures. Updaters don't run again: one may do more than set attributes.
    for (const child of this.getChildren()) {
      if (child instanceof Sequence) child._kmLayOutAgain();
    }
  }

  /**
   * Composite every visible sequence layer into a single canvas and return it.
   * Works headlessly (no DOM container needed); under the server skia backend
   * the result is a skia `Canvas`, on which a renderer can call
   * `.toBufferSync("raw")` for RGBA pixels.
   *
   * Unlike `Stage.toCanvas()`, this **reuses one scratch canvas** across calls.
   * Allocating a fresh skia `Canvas` per frame leaks native memory (invisible to
   * V8's GC), which balloons RSS and collapses throughput over a long render.
   *
   * In a browser, a frame that shows an `Image` loaded with `crossOrigin: null`
   * gives back a tainted canvas: it can be drawn, but `toDataURL()`, `toBlob()`
   * and `getImageData()` on it throw a `SecurityError`.
   */
  captureCanvas(): HTMLCanvasElement {
    const w = this.width();
    const h = this.height();
    let scratch = this._captureCanvas;
    if (!scratch) {
      scratch = Konva.Util.createCanvasElement();
      this._captureCanvas = scratch;
    }
    if (scratch.width !== w || scratch.height !== h) {
      scratch.width = w;
      scratch.height = h;
    }
    const ctx = scratch.getContext("2d");
    if (!ctx) return scratch;
    clearCanvas(scratch, ctx);
    for (const child of this.getChildren()) {
      if (child instanceof Konva.Layer && child.visible()) {
        // Force a synchronous scene draw so the layer's own canvas is current
        // (a `Sequence` may have only scheduled an async `batchDraw`).
        child.drawScene();
        ctx.drawImage(child.getNativeCanvasElement(), 0, 0, w, h);
      }
    }
    return scratch;
  }

  /**
   * Query the whole stage with a Konva selector (`#id`, `.name`, `TypeName`),
   * cached against the structure version — cheap to call every frame from any
   * updater, including across sequences (e.g. find the `#music` audio from a
   * voice-over sequence to duck it). Predicate selectors bypass the cache.
   */
  query<T extends Konva.Node = Konva.Node>(selector: QuerySelector): T[] {
    return runQuery(this, this._queryCache, selector) as T[];
  }

  /** First {@link query} match, or `null`. */
  queryOne<T extends Konva.Node = Konva.Node>(selector: QuerySelector): T | null {
    return (this.query<T>(selector)[0] as T | undefined) ?? null;
  }

  /** @internal — {@link RenderingAudioDriver} records one sample per audio per frame. */
  _collectAudioAsset(asset: AudioAsset): void {
    this._audioAssets.push(asset);
  }

  /**
   * Audio samples collected during offline rendering — one per {@link Audio}
   * per rendered frame. Feed these to an external mux pass (e.g. ffmpeg) to
   * assemble the audio track. Empty during preview.
   */
  getAudioAssets(): AudioAsset[] {
    return [...this._audioAssets];
  }

  /** Reset the collected audio samples — call before re-rendering a range. */
  clearAudioAssets(): void {
    this._audioAssets = [];
  }

  private _event(): CompositionEvent {
    return {
      frame: this._frame.get(),
      durationInFrames: this.durationInFrames.get(),
    };
  }

  private _applyFrame(frame: number, emit: boolean, force = false): void {
    // While a font loads, draw nothing — the stage stays transparent, so no frame
    // is painted over fonts that aren't there yet. Offline rendering never
    // buffers (fonts gate via delayRender), so this only affects preview.
    if (this._isSceneHidden()) return;
    for (const child of this.getChildren()) {
      if (child instanceof Sequence) child._apply(frame, force);
    }
    // Recorded after the apply, so nodes the frame itself rebuilds (a Text's
    // highlights, say) don't count as a structural change and defeat the next
    // same-frame dedupe. And only past the guard above: a call while hidden
    // paints nothing, so counting it would let `setFrame(0)` dedupe against a
    // frame never applied.
    this._lastAppliedStructure = structureVersion();
    if (emit) this._emitter.emit("time", this._event());
  }

  /** Hide every sequence (transparent stage) — used while fonts load. */
  private _hideAllSequences(): void {
    for (const child of this.getChildren()) {
      if (child instanceof Sequence) child._kmHide();
    }
  }

  private _scheduleTick(): void {
    if (!raf) return;
    this._rafId = raf(this._tick);
  }

  private _cancelTick(): void {
    if (this._rafId !== null && caf) {
      caf(this._rafId);
      this._rafId = null;
    }
  }

  private _tick = (now: number): void => {
    if (!this._isPlaying.get()) return;
    const rate = this._playbackRate.get();
    const elapsedMs = now - this._startWallMs;
    // round (not floor) so small negative advances still register frame-by-frame.
    const advance = Math.round((elapsedMs / 1000) * this.fps * rate);
    const lastFrame = this.durationInFrames.get() - 1;
    const target = Math.max(0, Math.min(lastFrame, this._startFrame + advance));

    if (target !== this._frame.get()) {
      this._frame.set(target);
      this._applyFrame(target, true);
    }

    const atEnd = rate > 0 && target >= lastFrame;
    const atStart = rate < 0 && target <= 0;
    if (atEnd || atStart) {
      if (this._loop.get()) {
        const wrap = atEnd ? 0 : lastFrame;
        this._startFrame = wrap;
        this._startWallMs = now;
        this._frame.set(wrap);
        this._applyFrame(wrap, true);
        this._scheduleTick();
        return;
      }
      this._cancelTick();
      this._isPlaying.set(false);
      return;
    }

    this._scheduleTick();
  };
}
