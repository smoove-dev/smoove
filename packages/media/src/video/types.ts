import type {
  FlexChildProps,
  ObjectFit,
  ObjectPosition,
  OriginProps,
  SizeInput,
  VideoSourceFactory,
} from "@smoove/core";
import type Konva from "konva";

/**
 * Config for {@link Video}. Mirrors {@link ImageConfig} plus Remotion's
 * `<Video>` playback props (`trimBefore`/`trimAfter`/`loop`/`muted`/`volume`/
 * `playbackRate`) and a `sourceFactory` dependency-injection seam.
 */
export type VideoConfig = Omit<Konva.GroupConfig, "width" | "height"> &
  FlexChildProps &
  OriginProps & {
    width?: SizeInput;
    height?: SizeInput;
    src: string;
    /** Human label for the audio mixer channel / UIs. Defaults to {@link src}. */
    name?: string;
    objectFit?: ObjectFit;
    objectPosition?: ObjectPosition;
    cornerRadius?: number | number[];
    /** Frames trimmed from the start of the media (composition fps). Remotion v4 name. */
    trimBefore?: number;
    /** Exclusive frame bound — media past this offset is trimmed (composition fps). */
    trimAfter?: number;
    /** @deprecated alias of {@link trimBefore} (Remotion's pre-v4.0.319 name). */
    startFrom?: number;
    /** @deprecated alias of {@link trimAfter} (Remotion's pre-v4.0.319 name). */
    endAt?: number;
    /** Repeat the trimmed clip within its sequence window instead of freezing on the last frame. */
    loop?: boolean;
    muted?: boolean;
    /** 0..1 */
    volume?: number;
    playbackRate?: number;
    /**
     * Whether `play()` waits for the first picture. Defaults to `true`. With
     * `false`, playback starts without it and it appears when it has loaded.
     * Rendering offline always waits for the picture of each frame.
     */
    waitForLoad?: boolean;
    /** Inject an alternative VideoSource. Defaults to BrowserVideoSource. */
    sourceFactory?: VideoSourceFactory;
  };
