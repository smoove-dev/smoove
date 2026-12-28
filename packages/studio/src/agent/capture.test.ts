import "konva/skia-backend";
import { Composition, Sequence } from "@smoove/core";
import { describe, expect, it } from "vitest";
import { encodePng, ensurePixelRatio } from "./capture.js";

function canvasThrowing(name: string, message: string): HTMLCanvasElement {
  return {
    toDataURL: () => {
      const err = new Error(message);
      err.name = name;
      throw err;
    },
  } as unknown as HTMLCanvasElement;
}

describe("encodePng", () => {
  it("explains a tainted canvas instead of passing on the browser's error", () => {
    const canvas = canvasThrowing("SecurityError", "Tainted canvases may not be exported.");
    expect(() => encodePng(canvas)).toThrow(/crossOrigin: null/);
  });

  it("lets any other error through", () => {
    expect(() => encodePng(canvasThrowing("Error", "out of memory"))).toThrow("out of memory");
  });
});

describe("ensurePixelRatio", () => {
  it("keeps each layer's image smoothing when it raises the ratio and puts it back", () => {
    const comp = new Composition({
      id: "smoothing",
      fps: 30,
      durationInFrames: 10,
      width: 40,
      height: 20,
    });
    const sharp = new Sequence({ imageSmoothingEnabled: false });
    const smooth = new Sequence();
    comp.add(sharp, smooth);
    const state = () =>
      [sharp, smooth].map((layer) => ({
        ratio: layer.getCanvas().getPixelRatio(),
        smoothing: layer.getContext()._context.imageSmoothingEnabled,
      }));
    const before = state();
    expect(before.map((s) => s.smoothing)).toEqual([false, true]);

    const restore = ensurePixelRatio(comp, 3);
    expect(state()).toEqual([
      { ratio: 3, smoothing: false },
      { ratio: 3, smoothing: true },
    ]);
    restore();
    expect(state()).toEqual(before);
  });
});
