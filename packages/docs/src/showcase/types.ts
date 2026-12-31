import type { Composition } from "@smoove/core";
import type { PlayerApi } from "@smoove/player";

/** One entry of data to make a video from, with a picture to tell it apart. */
export type Preset<P> = { id: string; label: string; image?: string; props: P };

/** What a compiled composition.ts exports. */
export type ShowcaseModule<P extends Record<string, unknown>> = {
  presets: Preset<P>[];
  /** Props that are read while building. Changing one needs a new composition. */
  rebuildOn: readonly (keyof P & string)[];
  create(props: P): Composition<P>;
  /** Rejects when the video can't read a sound file. Only where visitors can pick one. */
  readTrack?(src: string): Promise<void>;
};

/** Names of the props whose new value is loading, and of those that didn't load. */
export type SwapState = { rebuilding: string[]; failed: string[] };

/** The part of `<smoove-player>` that the controller uses. */
export type ShowcasePlayer = Pick<
  PlayerApi,
  | "setProps"
  | "getCurrentFrame"
  | "isPlaying"
  | "play"
  | "state"
  | "getVolume"
  | "setVolume"
  | "isMuted"
  | "setMuted"
  | "getPlaybackRate"
  | "setPlaybackRate"
> & { composition: Composition | null; setAttribute(name: string, value: string): void };
