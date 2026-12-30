import type { Composition } from "@smoove/core";
import type { PlaylistSource } from "./playlist.js";
import type { ReadonlySignal } from "./signal.js";

/**
 * The reactive state a `<smoove-player>` exposes to its descendant control
 * components. These are **stable** signals owned by the player — they survive
 * the `Composition` being swapped, so a control subscribes once on connect.
 * Composition-derived values mirror the live comp; `fullscreen` and `scale`
 * are player-owned (not part of core).
 */
export interface PlayerState {
  readonly frame: ReadonlySignal<number>;
  readonly playing: ReadonlySignal<boolean>;
  readonly duration: ReadonlySignal<number>;
  readonly loop: ReadonlySignal<boolean>;
  readonly rate: ReadonlySignal<number>;
  readonly volume: ReadonlySignal<number>;
  readonly muted: ReadonlySignal<boolean>;
  readonly fullscreen: ReadonlySignal<boolean>;
  readonly scale: ReadonlySignal<number>;
  /** `true` from the `waiting` event until `canplay`: files are still loading. */
  readonly buffering: ReadonlySignal<boolean>;
  /** `true` while `play()` waits for those files. `pause()` cancels it. */
  readonly playPending: ReadonlySignal<boolean>;
  /** The place of the current composition in the playlist, or -1. */
  readonly index: ReadonlySignal<number>;
  /** How many compositions the playlist has. 0 without one. */
  readonly count: ReadonlySignal<number>;
  /** The caption at the current frame, also while captions are hidden. "" for none. */
  readonly caption: ReadonlySignal<string>;
  /** Whether captions show over the video. */
  readonly captionsVisible: ReadonlySignal<boolean>;
  /** Whether the current composition has any captions. */
  readonly captionsAvailable: ReadonlySignal<boolean>;
}

/**
 * The control surface a `<smoove-player>` provides to its descendants and to
 * imperative consumers. `<smoove-player>` itself implements this interface, so
 * `el.closest("smoove-player")` (or the `playerContext`) yields a `PlayerApi`.
 * Method names mirror Remotion's `PlayerRef`.
 */
export interface PlayerApi {
  /** The mounted composition, or `null` before one is assigned. */
  readonly composition: Composition | null;
  /** The composition's frame rate (0 until a composition is mounted). */
  readonly fps: number;
  /** Stable reactive state for descendant controls to subscribe to. */
  readonly state: PlayerState;
  /** The compositions that play in a row. Empty without a playlist. */
  readonly playlist: readonly PlaylistSource[];

  /** Go to the next composition of the playlist. */
  next(): void;
  /** Go to the previous composition of the playlist. */
  previous(): void;
  /** Go to a place in the playlist. The current one starts again. */
  goTo(index: number): void;

  play(): void;
  pause(): void;
  /** Pause while playing or while a `play()` waits, otherwise play. */
  toggle(): void;
  stop(): void;
  seekTo(frame: number): void;
  /** Step the playhead by `delta` frames (negative steps backward). */
  stepBy(delta: number): void;
  getCurrentFrame(): number;
  isPlaying(): boolean;
  /** Push new props onto the mounted composition; it re-renders the current
      frame automatically. No-op before a composition is assigned. */
  setProps(props: Record<string, unknown>): void;

  setVolume(volume: number): void;
  getVolume(): number;
  mute(): void;
  unmute(): void;
  setMuted(muted: boolean): void;
  toggleMute(): void;
  isMuted(): boolean;

  setLoop(loop: boolean): void;
  toggleLoop(): void;
  isLooping(): boolean;

  /** Show captions over the video. Sets or removes the `captions` attribute. */
  setCaptionsVisible(visible: boolean): void;
  toggleCaptions(): void;

  setPlaybackRate(rate: number): void;
  getPlaybackRate(): number;

  requestFullscreen(): Promise<void>;
  exitFullscreen(): Promise<void>;
  toggleFullscreen(): void;
  isFullscreen(): boolean;
  getScale(): number;
}
