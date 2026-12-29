/**
 * Globally-overridable factories for the media sources and image loader that
 * nodes build at construction time. A server renderer swaps in Node-safe
 * implementations **before** any composition
 * is constructed (e.g. `@smoove/renderer`'s `setupServerRendering()`). In the
 * browser, importing `@smoove/media` registers its `Mediabunny*` sources; until
 * a factory is registered the defaults throw with guidance.
 */

import { bumpFontVersion } from "../layout/text/font-version.js";
import type { AudioSource, AudioSourceFactory } from "../media/audio/audio-source.js";
import type { VideoSource, VideoSourceFactory } from "../media/video/video-source.js";

/** A drawable, loaded image with intrinsic dimensions — what {@link ImageLoader} resolves. */
export type LoadedImage = CanvasImageSource & {
  readonly naturalWidth: number;
  readonly naturalHeight: number;
};

/**
 * How the browser requests a cross-origin image, as on `<img>`. `null` leaves
 * the attribute off, so the image needs no CORS header but taints the canvas.
 */
export type ImageCrossOrigin = "anonymous" | "use-credentials" | null;

/** Per-image options an {@link ImageLoader} may honor. */
export type ImageLoadOptions = {
  /** Unset means `"anonymous"`. Loaders that don't run in a browser ignore it. */
  crossOrigin?: ImageCrossOrigin;
  /**
   * Set while rendering offline. It aborts when the render is canceled or the
   * image is destroyed: end the request then. After a cancel, the next render loads
   * the image again.
   */
  signal?: AbortSignal;
};

/**
 * Loads an image source string into a drawable. Defaults to the DOM `<img>`
 * loader. In a browser preview, `options` is passed only when the `Image` sets
 * one of them. A loader that takes `src` alone always works.
 */
export type ImageLoader = (src: string, options?: ImageLoadOptions) => Promise<LoadedImage>;

function domLoadImage(src: string, options?: ImageLoadOptions): Promise<LoadedImage> {
  const crossOrigin = options?.crossOrigin === undefined ? "anonymous" : options.crossOrigin;
  return new Promise((resolve, reject) => {
    const img = document.createElement("img");
    if (crossOrigin !== null) img.crossOrigin = crossOrigin;
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

/**
 * A single, resolved font face — what {@link FontLoader} receives. `weight` and
 * `style` are normalized strings (e.g. `"400"`, `"italic"`); `src` is a font
 * file URL (browser) or path/URL (server). Mirrors `Font`'s internal face shape
 * without importing it (which would cycle: `font.ts` imports this module).
 */
export type FontFaceDescriptor = {
  readonly weight: string;
  readonly style: string;
  readonly src: string;
};

/**
 * Loads one font face into the active text backend. Defaults to the browser
 * `FontFace` API; a server renderer swaps in a skia-canvas implementation via
 * {@link setDefaultFontLoader}. Always call faces through {@link loadFontFace},
 * not this directly — that adds dedup so each face loads at most once.
 */
export type FontLoader = (family: string, face: FontFaceDescriptor) => Promise<void>;

function domLoadFont(family: string, face: FontFaceDescriptor): Promise<void> {
  // The FontFace API force-fetches and parses the binary — canvas text does NOT
  // trigger CSS @font-face lazy loading, so this is the reliable path for Konva.
  // Remote URLs are HTTP-cached by the browser; remote hosts must send CORS
  // headers or `.load()` rejects.
  const ff = new FontFace(family, `url(${face.src})`, {
    weight: face.weight,
    style: face.style,
  });
  return ff.load().then((loaded) => {
    (document as Document & { fonts: { add(f: FontFace): void } }).fonts.add(loaded);
  });
}

/**
 * Makes compressed audio and video decodable. Browsers decode natively, so the
 * default does nothing; a server renderer loads its decoders here, on first use.
 */
export type MediaCodecLoader = () => Promise<void>;

function unregisteredSource(kind: "Audio" | "Video"): never {
  throw new Error(
    `[smoove] No default ${kind} source factory registered. In the browser, ` +
      `import "@smoove/media" before constructing a composition; on the server, ` +
      `call setDefault${kind}SourceFactory() (e.g. @smoove/renderer's setup).`,
  );
}

let videoFactory: VideoSourceFactory = (): VideoSource => unregisteredSource("Video");
let audioFactory: AudioSourceFactory = (): AudioSource => unregisteredSource("Audio");
let imageLoader: ImageLoader = domLoadImage;
let fontLoader: FontLoader = domLoadFont;
let mediaCodecLoader: MediaCodecLoader = () => Promise.resolve();

/** Deduped face loads, keyed by `family|weight|style|src` — see {@link loadFontFace}. */
const fontCache = new Map<string, Promise<void>>();

export function setDefaultVideoSourceFactory(factory: VideoSourceFactory): void {
  videoFactory = factory;
}
export function getDefaultVideoSourceFactory(): VideoSourceFactory {
  return videoFactory;
}

export function setDefaultAudioSourceFactory(factory: AudioSourceFactory): void {
  audioFactory = factory;
}
export function getDefaultAudioSourceFactory(): AudioSourceFactory {
  return audioFactory;
}

export function setDefaultImageLoader(loader: ImageLoader): void {
  imageLoader = loader;
}
export function getDefaultImageLoader(): ImageLoader {
  return imageLoader;
}

export function setDefaultMediaCodecLoader(loader: MediaCodecLoader): void {
  mediaCodecLoader = loader;
}
/** Await this before decoding media that the runtime can't decode by itself. */
export function loadMediaCodecs(): Promise<void> {
  return mediaCodecLoader();
}

/** A `loader` that returns nothing counts as loaded at once. */
export function setDefaultFontLoader(
  loader: (...args: Parameters<FontLoader>) => Promise<void> | void,
): void {
  fontLoader = async (family, face) => loader(family, face);
}
export function getDefaultFontLoader(): FontLoader {
  return fontLoader;
}

/**
 * Load a single font face through the active {@link FontLoader}, deduped by
 * `family|weight|style|src` so the same face is fetched/registered at most once
 * across every `Font`, `Text`, and re-render. Returns the shared promise.
 */
export function loadFontFace(family: string, face: FontFaceDescriptor): Promise<void> {
  const key = `${family}|${face.weight}|${face.style}|${face.src}`;
  let p = fontCache.get(key);
  if (!p) {
    p = fontLoader(family, face).then(bumpFontVersion);
    fontCache.set(key, p);
  }
  return p;
}
