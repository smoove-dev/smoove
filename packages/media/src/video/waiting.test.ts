import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

// The engine looks for these once, when it is imported.
vi.hoisted(() => {
  globalThis.requestAnimationFrame = () => 1;
  globalThis.cancelAnimationFrame = () => {};
});

import { Composition, Sequence, type VideoSource } from "@smoove/core";
import { Video, type VideoConfig } from "./index.js";

const log = vi.spyOn(console, "error").mockImplementation(() => {});
beforeEach(() => void log.mockClear());
afterAll(() => {
  Reflect.deleteProperty(globalThis, "requestAnimationFrame");
  Reflect.deleteProperty(globalThis, "cancelAnimationFrame");
});

/** A source that loads when the test says so, and lands its seeks at once. */
function slowSource() {
  const readyCbs = new Set<() => void>();
  let resolve = () => {};
  let reject: (err: Error) => void = () => {};
  const loading = new Promise<void>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  let isReady = false;
  const noop = () => {};
  const seeks: number[] = [];
  const source: VideoSource = {
    load: () => loading,
    element: null,
    naturalWidth: 64,
    naturalHeight: 48,
    duration: 9,
    currentTime: 0,
    get isReady() {
      return isReady;
    },
    seek: async (time: number) => void seeks.push(time),
    play: () => Promise.resolve(),
    pause: noop,
    setMuted: noop,
    setVolume: noop,
    setPlaybackRate: noop,
    onReady(cb) {
      readyCbs.add(cb);
      return () => readyCbs.delete(cb);
    },
    onFrame: () => noop,
    // Never settles its load, as a custom source might not.
    destroy: () => readyCbs.clear(),
  };
  return {
    source,
    seeks,
    load() {
      isReady = true;
      for (const cb of [...readyCbs]) cb();
      resolve();
    },
    fail: () => reject(new Error("no such file")),
  };
}

let n = 0;
function setup({ from = 0, ...config }: Partial<VideoConfig> & { from?: number } = {}) {
  const comp = new Composition({
    id: `video-waiting-${n++}`,
    width: 64,
    height: 48,
    fps: 30,
    durationInFrames: 90,
    mode: "preview",
  });
  const seq = new Sequence({ from, durationInFrames: 30 });
  comp.add(seq);
  const sources: Array<ReturnType<typeof slowSource>> = [];
  const video = new Video({
    src: "talk.mp4",
    width: 64,
    height: 48,
    sourceFactory: () => {
      const next = slowSource();
      sources.push(next);
      return next.source;
    },
    ...config,
  });
  seq.add(video);
  return { comp, video, sources };
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("play() and a Video that loads", () => {
  it.each([
    ["in the first scene", 0],
    ["in a later scene", 30],
  ])("waits for one %s", async (_name, from) => {
    const { comp, sources } = setup({ from });
    comp.play();
    expect(comp.isPlaying.get()).toBe(false);
    sources[0]?.load();
    await settle();
    expect(comp.isPlaying.get()).toBe(true);
    comp.destroy();
  });

  it("has the picture it starts with, also after a trim", async () => {
    const { comp, sources } = setup({ from: 30, trimBefore: 60 });
    comp.play();
    sources[0]?.load();
    await settle();
    expect(sources[0]?.seeks).toEqual([2]);
    comp.destroy();
  });

  it("has the picture of the current frame when it starts halfway", async () => {
    const { comp, sources } = setup();
    comp.setFrame(15);
    comp.play();
    sources[0]?.load();
    await settle();
    expect(new Set(sources[0]?.seeks)).toEqual(new Set([0.5]));
    comp.destroy();
  });

  it("starts without one that fails", async () => {
    const { comp, sources } = setup();
    comp.play();
    sources[0]?.fail();
    await settle();
    expect(comp.isPlaying.get()).toBe(true);
    expect(log).toHaveBeenCalledTimes(1);
    comp.destroy();
  });

  it("starts without one that is destroyed", async () => {
    const { comp, video } = setup();
    comp.play();
    video.destroy();
    await settle();
    expect(comp.isPlaying.get()).toBe(true);
    comp.destroy();
  });

  it("doesn't wait for one with waitForLoad: false", () => {
    const { comp } = setup({ waitForLoad: false });
    comp.play();
    expect(comp.isPlaying.get()).toBe(true);
    comp.destroy();
  });
});

it("stops waiting when suspended, and waits for the new load after the resume", async () => {
  const { comp, sources } = setup();
  const ready = comp.whenReady();
  comp.suspend();
  await ready;
  expect(comp.isBuffering.get()).toBe(false);
  comp.resume();
  expect(comp.isBuffering.get()).toBe(true);
  expect(sources).toHaveLength(2);
  sources[1]?.load();
  await comp.whenReady();
  expect(comp.isBuffering.get()).toBe(false);
  comp.destroy();
});
