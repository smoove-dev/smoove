import type { LoadedImage } from "@smoove/core";
import { loadImage } from "skia-canvas";

/**
 * Server image loader backed by skia-canvas. Returns a drawable usable by the
 * konva skia backend. skia-canvas `Image` exposes `width`/`height` but not
 * `naturalWidth`/`naturalHeight`, which `@smoove/core`'s `Image` layout
 * reads — so we define them from the decoded dimensions.
 *
 * Ignores the loader's `crossOrigin` option: CORS is a browser rule, and nothing
 * here taints a canvas.
 */
export async function loadImageNode(src: string): Promise<LoadedImage> {
  const img = await loadImage(src);
  Object.defineProperty(img, "naturalWidth", {
    get: () => img.width,
    configurable: true,
  });
  Object.defineProperty(img, "naturalHeight", {
    get: () => img.height,
    configurable: true,
  });
  return img as unknown as LoadedImage;
}
