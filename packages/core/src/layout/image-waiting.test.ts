import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The engine looks for these once, when it is imported.
vi.hoisted(() => {
  globalThis.requestAnimationFrame = () => 1;
  globalThis.cancelAnimationFrame = () => {};
});

import Konva from "konva";
import { Composition } from "../engine/composition.js";
import type { LoadedImage } from "../engine/runtime-defaults.js";
import { Sequence } from "../engine/sequence.js";
import { Image, type ImageConfig } from "./image.js";

afterAll(() => {
  Reflect.deleteProperty(globalThis, "requestAnimationFrame");
  Reflect.deleteProperty(globalThis, "cancelAnimationFrame");
});

const log = vi.spyOn(console, "error").mockImplementation(() => {});
beforeEach(() => void log.mockClear());
afterEach(() => {
  vi.unstubAllGlobals();
});

function bitmap(): LoadedImage {
  const canvas = Konva.Util.createCanvasElement();
  Object.defineProperty(canvas, "naturalWidth", { value: 10 });
  Object.defineProperty(canvas, "naturalHeight", { value: 10 });
  return canvas as unknown as LoadedImage;
}

let n = 0;
function setup({ from = 0, mode = "preview" as "preview" | "rendering" } = {}) {
  const comp = new Composition({
    id: `image-waiting-${n++}`,
    width: 10,
    height: 10,
    fps: 30,
    durationInFrames: 20,
    mode,
  });
  const seq = new Sequence({ from, durationInFrames: 5 });
  comp.add(seq);
  let resolve: (img: LoadedImage) => void = () => {};
  let reject: (err: Error) => void = () => {};
  const add = (config: Partial<ImageConfig> = {}) => {
    const loader = () =>
      new Promise<LoadedImage>((yes, no) => {
        resolve = yes;
        reject = no;
      });
    const image = new Image({ src: "a.png", width: 10, height: 10, loader, ...config });
    seq.add(image);
    return image;
  };
  return { comp, seq, add, load: () => resolve(bitmap()), fail: () => reject(new Error("404")) };
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("play() and an Image that loads", () => {
  it.each([
    ["in the first scene", 0],
    ["in a later scene", 10],
  ])("waits for one %s", async (_name, from) => {
    const { comp, seq, add, load } = setup({ from });
    add();
    comp.play();
    expect(comp.isPlaying.get()).toBe(false);
    expect(comp.isBuffering.get()).toBe(true);
    if (from === 0) expect(seq.visible()).toBe(true);
    load();
    await settle();
    expect(comp.isPlaying.get()).toBe(true);
    comp.destroy();
  });

  it("starts without one that fails", async () => {
    const { comp, add, fail } = setup();
    add();
    comp.play();
    fail();
    await settle();
    expect(comp.isPlaying.get()).toBe(true);
    expect(log).toHaveBeenCalledTimes(1);
    comp.destroy();
  });

  it("starts without one that is destroyed", async () => {
    const { comp, add } = setup();
    const image = add();
    comp.play();
    image.destroy();
    await settle();
    expect(comp.isPlaying.get()).toBe(true);
    comp.destroy();
  });

  it("doesn't wait for one with waitForLoad: false", () => {
    const { comp, add } = setup();
    add({ waitForLoad: false });
    comp.play();
    expect(comp.isPlaying.get()).toBe(true);
    comp.destroy();
  });

  it("doesn't wait for one that loaded before", async () => {
    const { comp, add, load } = setup({ from: 10 });
    add();
    load();
    await settle();
    comp.play();
    expect(comp.isPlaying.get()).toBe(true);
    comp.destroy();
  });

  it("goes on when one is added during playback", () => {
    const { comp, add } = setup();
    comp.play();
    add();
    comp.setFrame(1);
    comp.refresh();
    expect(comp.isBuffering.get()).toBe(false);
    expect(comp.isPlaying.get()).toBe(true);
    comp.destroy();
  });

  it("doesn't wait again for one it gave up on", async () => {
    vi.useFakeTimers();
    try {
      const { comp, add } = setup();
      vi.spyOn(console, "warn").mockImplementationOnce(() => {});
      add();
      comp.play();
      await vi.advanceTimersByTimeAsync(10_000);
      expect(comp.isPlaying.get()).toBe(true);
      comp.pause();
      comp.play();
      expect(comp.isPlaying.get()).toBe(true);
      comp.destroy();
    } finally {
      vi.useRealTimers();
    }
  });

  it("waits for an element that still loads", async () => {
    const listeners = new Map<string, () => void>();
    const element = Object.assign(bitmap(), {
      complete: false,
      addEventListener: (type: string, fn: () => void) => listeners.set(type, fn),
      removeEventListener: (type: string) => listeners.delete(type),
    });
    const { comp, add } = setup();
    add({ src: element as unknown as HTMLImageElement });
    comp.play();
    expect(comp.isPlaying.get()).toBe(false);
    listeners.get("load")?.();
    await settle();
    expect(comp.isPlaying.get()).toBe(true);
    comp.destroy();
  });
});

it("is on screen before playback starts, and ready once it was drawn out of sight", async () => {
  let drawn = () => {};
  const createImageBitmap = vi.fn(
    () => new Promise((resolve) => (drawn = () => resolve({ close: () => {} }))),
  );
  vi.stubGlobal("createImageBitmap", createImageBitmap);
  const { comp, add, load } = setup();
  const image = add();
  comp.play();
  load();
  await settle();
  expect(image.findOne<Konva.Image>("Image")?.image()).toBeDefined();
  expect(createImageBitmap).toHaveBeenCalledTimes(1);
  expect(comp.isPlaying.get()).toBe(false);
  drawn();
  await settle();
  expect(comp.isPlaying.get()).toBe(true);
  comp.destroy();
});

it("never holds playback in a render, which waits frame by frame", async () => {
  vi.stubGlobal("__KONVA_MOTION_RENDERING__", true);
  const createImageBitmap = vi.fn();
  vi.stubGlobal("createImageBitmap", createImageBitmap);
  const { comp, add, load } = setup({ mode: "rendering" });
  add();
  const frame = comp.renderFrame(0);
  expect(comp.isBuffering.get()).toBe(false);
  load();
  await frame;
  expect(createImageBitmap).not.toHaveBeenCalled();
});
