import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The engine looks for these once, when it is imported.
vi.hoisted(() => {
  globalThis.requestAnimationFrame = () => 1;
  globalThis.cancelAnimationFrame = () => {};
});

import { Rect } from "../layout/shapes.js";
import { Composition } from "./composition.js";
import { Sequence } from "./sequence.js";

afterAll(() => {
  Reflect.deleteProperty(globalThis, "requestAnimationFrame");
  Reflect.deleteProperty(globalThis, "cancelAnimationFrame");
});

const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
beforeEach(() => {
  vi.useFakeTimers();
  warn.mockClear();
});
afterEach(() => void vi.useRealTimers());

let n = 0;
function setup(options: { maxWaitInSeconds?: number } = {}) {
  const comp = new Composition({
    id: `waiting-${n++}`,
    width: 8,
    height: 8,
    fps: 30,
    durationInFrames: 20,
    ...options,
  });
  const seq = new Sequence();
  seq.add(new Rect({ width: 8, height: 8 }));
  comp.add(seq);
  return { comp, seq };
}

function pending() {
  let resolve = () => {};
  let reject = () => {};
  const load = new Promise<void>((yes, no) => {
    resolve = yes;
    reject = () => no(new Error("broken"));
  });
  return { load, resolve, reject };
}
const settle = () => vi.advanceTimersByTimeAsync(0);

describe("registerAsset", () => {
  it("hides the scene unless told not to", () => {
    const { comp, seq } = setup();
    void comp.registerAsset(pending().load, { hidesScene: false });
    expect(comp.isBuffering.get()).toBe(true);
    expect(seq.visible()).toBe(true);
    void comp.registerAsset(pending().load, "font");
    expect(seq.visible()).toBe(false);
  });

  it("shows the scene as soon as nothing that hides it is loading", async () => {
    const { comp, seq } = setup();
    const font = pending();
    const image = pending();
    void comp.registerAsset(font.load);
    void comp.registerAsset(image.load, { hidesScene: false });
    font.resolve();
    await settle();
    expect(seq.visible()).toBe(true);
    expect(comp.isBuffering.get()).toBe(true);
    image.resolve();
    await settle();
    expect(comp.buffer.get()).toBe("ready");
  });

  it("draws seeks while it waits, unless the scene is hidden", () => {
    const { comp, seq } = setup();
    const frames: number[] = [];
    seq.register((frame) => frames.push(frame));
    void comp.registerAsset(pending().load, { hidesScene: false });
    comp.setFrame(3);
    expect(frames).toEqual([3]);
  });

  it("gives true for work that finished or failed, and false when the wait ran out", async () => {
    const { comp } = setup();
    const done = pending();
    const failed = pending();
    const results = [
      comp.registerAsset(done.load, { maxWaitInSeconds: 5 }),
      comp.registerAsset(failed.load, { maxWaitInSeconds: 5 }),
      comp.registerAsset(pending().load, { label: "captions", maxWaitInSeconds: 5 }),
    ];
    done.resolve();
    failed.reject();
    await vi.advanceTimersByTimeAsync(4999);
    expect(comp.isBuffering.get()).toBe(true);
    await vi.advanceTimersByTimeAsync(1);
    expect(await Promise.all(results)).toEqual([true, true, false]);
    expect(comp.isBuffering.get()).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]?.[0]).toContain("captions");
  });

  it("draws the frame again when something arrives after its wait ran out", async () => {
    const { comp, seq } = setup();
    const late = pending();
    void comp.registerAsset(late.load, { maxWaitInSeconds: 1 });
    await vi.advanceTimersByTimeAsync(1000);
    const drawn = vi.fn();
    seq.register(drawn);
    late.resolve();
    await settle();
    expect(drawn).toHaveBeenCalled();
  });
});

describe("the longest wait", () => {
  it("is 10 seconds by default, and starts playback", async () => {
    const { comp } = setup();
    void comp.registerAsset(pending().load);
    comp.play();
    await vi.advanceTimersByTimeAsync(9999);
    expect(comp.isPlaying.get()).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(comp.isPlaying.get()).toBe(true);
    comp.destroy();
  });

  it("can be changed for the composition", async () => {
    const { comp } = setup({ maxWaitInSeconds: 2 });
    void comp.registerAsset(pending().load);
    await vi.advanceTimersByTimeAsync(2000);
    expect(comp.buffer.get()).toBe("ready");
  });

  it("never waits with 0", async () => {
    const { comp, seq } = setup({ maxWaitInSeconds: 0 });
    const inTime = comp.registerAsset(pending().load);
    expect(comp.isBuffering.get()).toBe(false);
    expect(seq.visible()).toBe(true);
    comp.play();
    expect(comp.isPlaying.get()).toBe(true);
    expect(await inTime).toBe(false);
    expect(warn).not.toHaveBeenCalled();
    comp.destroy();
  });

  it("waits as long as it takes with Infinity", async () => {
    const { comp } = setup({ maxWaitInSeconds: Number.POSITIVE_INFINITY });
    void comp.registerAsset(pending().load);
    await vi.advanceTimersByTimeAsync(3_600_000);
    expect(comp.isBuffering.get()).toBe(true);
    comp.destroy();
  });

  it.each([-1, Number.NaN])("refuses %s", (maxWaitInSeconds) => {
    expect(() => setup({ maxWaitInSeconds })).toThrow("maxWaitInSeconds");
  });
});

describe("a play() that waits", () => {
  it("is reported until playback starts", async () => {
    const { comp } = setup();
    const { load, resolve } = pending();
    void comp.registerAsset(load);
    expect(comp.isPlayPending.get()).toBe(false);
    comp.play();
    expect(comp.isPlayPending.get()).toBe(true);
    resolve();
    await settle();
    expect(comp.isPlayPending.get()).toBe(false);
    expect(comp.isPlaying.get()).toBe(true);
    comp.destroy();
  });

  it.each(["pause", "stop", "suspend"] as const)("is canceled by %s()", async (method) => {
    const { comp } = setup();
    const { load, resolve } = pending();
    void comp.registerAsset(load);
    comp.play();
    comp[method]();
    expect(comp.isPlayPending.get()).toBe(false);
    resolve();
    await settle();
    expect(comp.isPlaying.get()).toBe(false);
  });

  it("can be canceled by a listener that hears it is ready", async () => {
    const { comp } = setup();
    const { load, resolve } = pending();
    void comp.registerAsset(load);
    comp.play();
    comp.isBuffering.subscribe(() => comp.pause());
    resolve();
    await settle();
    expect(comp.isPlaying.get()).toBe(false);
  });
});

it("lets go of everything when it is destroyed", async () => {
  const { comp } = setup();
  const inTime = comp.registerAsset(pending().load);
  let ready = false;
  void comp.whenReady().then(() => {
    ready = true;
  });
  comp.play();
  comp.destroy();
  await settle();
  expect(ready).toBe(true);
  expect(await inTime).toBe(false);
  expect(comp.isBuffering.get()).toBe(false);
  expect(vi.getTimerCount()).toBe(0);
});

it("is ready even when the scene throws on its first frame", async () => {
  const { comp, seq } = setup();
  const onError = vi.fn();
  process.once("unhandledRejection", onError);
  const { load, resolve } = pending();
  void comp.registerAsset(load);
  seq.register(() => {
    throw new Error("broken scene");
  });
  resolve();
  await settle();
  expect(comp.buffer.get()).toBe("ready");
  vi.useRealTimers();
  await vi.waitFor(() => expect(onError).toHaveBeenCalledTimes(1));
});
