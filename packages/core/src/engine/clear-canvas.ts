/**
 * Empty a canvas that is reused between frames, and drop its context state.
 *
 * A browser marks a canvas as tainted once a cross-origin image without CORS is
 * drawn on it, and only a resize clears that: after `reset()` or `clearRect()`
 * the canvas is blank but still unreadable. So in a browser, resize, or one
 * tainted image would block every later use of the canvas.
 *
 * skia-canvas has no taint, but it records every draw and replays the whole
 * history on each pixel read. `clearRect` only appends to that; `reset()`
 * truncates it and keeps the surface.
 */
export function clearCanvas(
  canvas: { width: number; height: number },
  ctx: CanvasRenderingContext2D & { reset?(): void },
): void {
  if (typeof document !== "undefined") {
    const { width } = canvas;
    canvas.width = width;
  } else if (typeof ctx.reset === "function") {
    ctx.reset();
  } else {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }
}
