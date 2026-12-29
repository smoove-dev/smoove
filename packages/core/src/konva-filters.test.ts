import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Rect } from "./index.js";
import Konva from "./konva.js";

// Nothing here may import "konva": that would load the filters this checks for.

const createCanvas = Konva.Util.createCanvasElement;

/** A canvas like Safari's, whose context has no `filter`. */
function canvasWithoutFilter(): HTMLCanvasElement {
  const canvas = createCanvas();
  const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
  const limited = new Proxy(ctx, {
    has: (target, key) => key !== "filter" && key in target,
    get: (target, key) => {
      const value = Reflect.get(target, key, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
    set: (target, key, value) => Reflect.set(target, key, value, target),
  });
  canvas.getContext = (() => limited) as unknown as typeof canvas.getContext;
  return canvas;
}

beforeEach(() => {
  Konva.Util.createCanvasElement = canvasWithoutFilter;
});

afterEach(() => {
  Konva.Util.createCanvasElement = createCanvas;
  vi.restoreAllMocks();
});

/** The pixels of a small cached rect, drawn through `filters`. */
function pixels(filters: string[]): number[] {
  const rect = new Rect({ width: 8, height: 8, fill: "#c86432" });
  rect.cache({ pixelRatio: 1, offset: 4 });
  rect.filters(filters as never);
  const canvas = (
    rect as unknown as { _getCachedSceneCanvas(): { _canvas: HTMLCanvasElement } }
  )._getCachedSceneCanvas()._canvas;
  const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
  return [...ctx.getImageData(0, 0, 16, 16).data];
}

it.each([
  "blur(4px)",
  "brightness(1.5)",
  "contrast(1.5)",
  "grayscale(1)",
  "invert(1)",
  "sepia(1)",
])("runs %s where the canvas has no filter", (filter) => {
  // Konva catches what a filter throws and logs it.
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  expect(pixels([filter])).not.toEqual(pixels([]));
  expect(error).not.toHaveBeenCalled();
});
