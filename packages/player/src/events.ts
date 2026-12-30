import type { Composition } from "@smoove/core";

/**
 * Detail payloads for the DOM `CustomEvent`s dispatched by `<smoove-player>`.
 * Events bubble and are composed, except `frameupdate`, `captionchange` and
 * `fullscreenchange`, which are only sent to the player itself. Subscribe with
 * `player.addEventListener("frameupdate", (e) => e.detail.frame)`.
 */

/** `frameupdate` — fires on every frame change (playback + seeking). */
export interface FrameUpdateDetail {
  frame: number;
}

/** `timeupdate` — throttled (~4/s) periodic update during playback. */
export interface TimeUpdateDetail {
  frame: number;
  time: number;
  durationInFrames: number;
  durationInSeconds: number;
}

/** `seeked` — an explicit seek (seek bar, `seekTo`, arrow keys). */
export interface SeekedDetail {
  frame: number;
}

/** `play` / `pause` / `ended`. */
export interface PlayPauseDetail {
  frame: number;
}

/** `captionchange` — another caption, or none. Also sent while captions are hidden. */
export interface CaptionChangeDetail {
  /** "" when there is no caption at this frame. */
  text: string;
  frame: number;
}

/** `ratechange` — playback speed changed. */
export interface RateChangeDetail {
  playbackRate: number;
}

/** `volumechange` — volume changed. */
export interface VolumeChangeDetail {
  volume: number;
}

/** `mutechange` — mute state toggled. */
export interface MuteChangeDetail {
  muted: boolean;
}

/**
 * `fullscreenchange`: this player entered or left fullscreen. The browser sends
 * the player an event with the same name and no detail, so call
 * `player.isFullscreen()` in the listener.
 */
export interface FullscreenChangeDetail {
  isFullscreen: boolean;
}

/** `scalechange` — the letterbox scale factor changed. */
export interface ScaleChangeDetail {
  scale: number;
}

/**
 * `error` — an exception thrown while mounting, starting playback, or loading `src` or a
 * playlist, or captions or a transcript that failed or came too late.
 */
export interface PlayerErrorDetail {
  error: unknown;
  /** The place of the composition in the playlist, when it comes from one. */
  index?: number;
}

/** `itemchange` — another composition of the playlist is on screen. */
export interface ItemChangeDetail {
  index: number;
  /** -1 for the first one of a list. */
  previousIndex: number;
  composition: Composition;
}

/** `itemended` — a composition of the playlist reached its end. */
export interface ItemEndedDetail {
  index: number;
}

/** `loadstart` — a remote `src` load began. */
export interface LoadStartDetail {
  src: string;
}

/** `loaded` — a remote `src` resolved and its composition was mounted. */
export interface LoadedDetail {
  src: string;
  composition: Composition;
}

/** Maps each event name to its `CustomEvent` detail type. */
export interface SmoovePlayerEventMap {
  play: CustomEvent<PlayPauseDetail>;
  pause: CustomEvent<PlayPauseDetail>;
  ended: CustomEvent<PlayPauseDetail>;
  seeked: CustomEvent<SeekedDetail>;
  frameupdate: CustomEvent<FrameUpdateDetail>;
  timeupdate: CustomEvent<TimeUpdateDetail>;
  captionchange: CustomEvent<CaptionChangeDetail>;
  ratechange: CustomEvent<RateChangeDetail>;
  volumechange: CustomEvent<VolumeChangeDetail>;
  mutechange: CustomEvent<MuteChangeDetail>;
  fullscreenchange: CustomEvent<FullscreenChangeDetail>;
  scalechange: CustomEvent<ScaleChangeDetail>;
  itemchange: CustomEvent<ItemChangeDetail>;
  itemended: CustomEvent<ItemEndedDetail>;
  error: CustomEvent<PlayerErrorDetail>;
  loadstart: CustomEvent<LoadStartDetail>;
  loaded: CustomEvent<LoadedDetail>;
}
