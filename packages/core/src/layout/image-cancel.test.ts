import Konva from "konva";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Composition } from "../engine/composition.js";
import type { ImageLoader, LoadedImage } from "../engine/runtime-defaults.js";
import { Sequence } from "../engine/sequence.js";
import { Image } from "./image.js";

function bitmap(): LoadedImage {
  const canvas = Konva.Util.createCanvasElement();
  Object.defineProperty(canvas, "naturalWidth", { value: 10 });
  Object.defineProperty(canvas, "naturalHeight", { value: 10 });
  return canvas as unknown as LoadedImage;
}

/** A loader whose loads the test settles by hand. It ignores the signal. */
function manualLoader() {
  const loads: Array<{ resolve: (img: LoadedImage) => void; reject: (e: Error) => void }> = [];
  const signals: Array<AbortSignal | undefined> = [];
  const loader: ImageLoader = (_src, options) => {
    signals.push(options?.signal);
    return new Promise((resolve, reject) => loads.push({ resolve, reject }));
  };
  return { loader, loads, signals };
}

function rendering(loader: ImageLoader) {
  // What a server renderer sets before anything is constructed.
  vi.stubGlobal("__KONVA_MOTION_RENDERING__", true);
  const comp = new Composition({ id: "t", width: 10, height: 10, fps: 30, durationInFrames: 10 });
  const seq = new Sequence({ from: 0, durationInFrames: 10 });
  const image = new Image({ src: "a", width: 10, height: 10, loader });
  seq.add(image);
  comp.add(seq);
  return { comp, image, shown: () => image.findOne<Konva.Image>("Image")?.image() };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("canceling an Image load", () => {
  it("fails every frame that waits, also when the loader ignores the signal", async () => {
    const { loader, signals } = manualLoader();
    const { comp, image } = rendering(loader);
    const frames = [comp.renderFrame(0), comp.renderFrame(0)];
    image._kmCancelLoad();
    const results = await Promise.allSettled(frames);
    expect(results.map((r) => r.status === "rejected" && String(r.reason))).toEqual([
      "Error: [smoove] the image load was canceled",
      "Error: [smoove] the image load was canceled",
    ]);
    expect(signals.map((s) => s?.aborted)).toEqual([true]);
  });

  it("reports a loader that throws on every render, not only on the first", async () => {
    let calls = 0;
    const { comp, image } = rendering(() => {
      if (++calls > 1) throw new Error("no loader");
      return new Promise(() => {});
    });
    image._kmCancelLoad();
    await expect(comp.renderFrame(0)).rejects.toThrow("no loader");
    await expect(comp.renderFrame(0)).rejects.toThrow("no loader");
  });

  it("ends the load when the image or its parent is destroyed, and frees the frame", async () => {
    for (const destroy of ["image", "comp"] as const) {
      const { loader, signals } = manualLoader();
      const nodes = rendering(loader);
      const frame = nodes.comp.renderFrame(0);
      nodes[destroy].destroy();
      await frame;
      expect(signals.map((s) => s?.aborted)).toEqual([true]);
    }
  });

  it("loads again on the next frame, and ignores what the first load brings", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { loader, loads } = manualLoader();
    const { comp, image, shown } = rendering(loader);
    image._kmCancelLoad();
    let drawn = false;
    const frame = comp.renderFrame(0).then(() => {
      drawn = true;
    });
    expect(loads).toHaveLength(2);
    loads[0]?.resolve(bitmap());
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(drawn).toBe(false);
    expect(shown()).toBeUndefined();
    const second = bitmap();
    loads[1]?.resolve(second);
    await frame;
    expect(shown()).toBe(second);
    expect(log).not.toHaveBeenCalled();
  });

  it("places the origin again once the image has loaded after a cancel", async () => {
    const { loader, loads } = manualLoader();
    vi.stubGlobal("__KONVA_MOTION_RENDERING__", true);
    const comp = new Composition({ id: "t", width: 10, height: 10, fps: 30, durationInFrames: 10 });
    const seq = new Sequence({ from: 0, durationInFrames: 10 });
    const image = new Image({ src: "a", loader, origin: "center", scaleX: 2, scaleY: 2 });
    seq.add(image);
    comp.add(seq);
    image._kmCancelLoad();
    const frame = comp.renderFrame(0);
    const corner = () => image.getAbsoluteTransform().point({ x: 0, y: 0 });
    expect(corner()).toEqual({ x: 0, y: 0 });
    loads[1]?.resolve(bitmap());
    await frame;
    expect(corner().x).toBeLessThan(0);
  });

  it("doesn't try again after a load that failed by itself", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { loader, loads } = manualLoader();
    const { comp, image } = rendering(loader);
    const frame = comp.renderFrame(0);
    loads[0]?.reject(new Error("no"));
    await frame;
    image._kmCancelLoad();
    await comp.renderFrame(1);
    expect(loads).toHaveLength(1);
    expect(log).toHaveBeenCalledTimes(1);
  });
});
