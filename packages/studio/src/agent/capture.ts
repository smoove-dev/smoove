import { type Composition, VIDEO_MARK } from "@smoove/core";
import type Konva from "konva";
import { holdPlayerSignals } from "../signals/signal-bridge.js";

/**
 * Make sure every layer's backing canvas holds at least `ratio` pixels per
 * composition pixel, so a capture at the requested width isn't upscaled from a
 * small on-screen canvas. Returns an undo that puts the original ratios back.
 * Raising a ratio clears that canvas; the caller redraws before the browser
 * paints.
 */
export function ensurePixelRatio(comp: Composition, ratio: number): () => void {
  const changed: Array<[Konva.Layer, number]> = [];
  for (const layer of comp.getLayers()) {
    const current = layer.getCanvas().getPixelRatio();
    if (current + 1e-6 < ratio) {
      changed.push([layer, current]);
      setPixelRatio(layer, ratio);
    }
  }
  return () => {
    for (const [layer, old] of changed) setPixelRatio(layer, old);
  };
}

function setPixelRatio(layer: Konva.Layer, ratio: number): void {
  layer.getCanvas().setPixelRatio(ratio);
  // That resizes the canvas, which resets its context, so put the layer's
  // smoothing setting back.
  layer.getContext()._context.imageSmoothingEnabled = layer.imageSmoothingEnabled();
}

/** Synchronously redraw every visible layer, so its canvas is current. */
export function redrawVisible(comp: Composition): void {
  for (const layer of comp.getLayers()) {
    if (layer.visible()) layer.drawScene();
  }
}

/**
 * Copy `source` into a new canvas `width` × `height`. Halves in steps first,
 * since one big downscale with bilinear smoothing drops detail.
 */
export function scaleCanvas(
  source: HTMLCanvasElement,
  width: number,
  height: number,
): HTMLCanvasElement {
  let cur: HTMLCanvasElement = source;
  while (cur.width / 2 >= width && cur.height / 2 >= height) {
    const half = makeCanvas(Math.round(cur.width / 2), Math.round(cur.height / 2));
    draw(half, cur);
    cur = half;
  }
  const out = makeCanvas(width, height);
  draw(out, cur);
  return out;
}

/** The browser refused to export a canvas that a cross-origin image has tainted. */
export class TaintedCanvasError extends Error {
  override name = "TaintedCanvasError";
}

/**
 * Encode as PNG. Synchronous on purpose: Chrome runs `toBlob` in idle time, and
 * a busy studio tab has none, so `toBlob` sat about a second on its fallback
 * deadline. `toDataURL` costs a few milliseconds at snapshot sizes.
 */
export function encodePng(canvas: HTMLCanvasElement): Blob {
  let url: string;
  try {
    url = canvas.toDataURL("image/png");
  } catch (err) {
    if ((err as Error | undefined)?.name !== "SecurityError") throw err;
    throw new TaintedCanvasError(
      "The browser won't export this frame: it draws a cross-origin image that taints the " +
        "canvas, such as an Image with crossOrigin: null. Serve the image with an " +
        "Access-Control-Allow-Origin header and leave crossOrigin unset.",
    );
  }
  const base64 = url.slice(url.indexOf(",") + 1);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: "image/png" });
}

export function makeCanvas(width: number, height: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  return c;
}

function draw(target: HTMLCanvasElement, source: HTMLCanvasElement): void {
  const ctx = target.getContext("2d");
  if (!ctx) throw new Error("The browser couldn't create a 2D canvas for the snapshot.");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, target.width, target.height);
}

/**
 * Draw each frame, hand the full-size capture to `use` (it's a reused
 * scratch canvas: copy it before returning), then put back the frame and
 * playback the user had. Returns the video nodes visible in any frame.
 */
export async function captureFrames(
  comp: Composition,
  frames: number[],
  ratio: number,
  use: (canvas: HTMLCanvasElement, index: number) => void,
): Promise<Konva.Node[]> {
  const original = comp.frame.get();
  const wasPlaying = comp.isPlaying.get();
  if (wasPlaying) comp.pause();
  const videos = new Set<Konva.Node>();
  const restoreRatio = ensurePixelRatio(comp, ratio);
  const release = holdPlayerSignals();
  try {
    for (let i = 0; i < frames.length; i++) {
      // Microtasks only when nothing gates the frame, so the browser gets
      // no chance to paint a captured frame on screen.
      await comp.renderFrame(frames[i] as number);
      for (const v of comp.find((n: Konva.Node) => n.getAttr(VIDEO_MARK) === true)) {
        if (v.isVisible()) videos.add(v);
      }
      use(comp.captureCanvas(), i);
    }
  } finally {
    restoreRatio();
    comp.setFrame(original);
    redrawVisible(comp);
    release();
    if (wasPlaying) comp.play();
  }
  return [...videos];
}
