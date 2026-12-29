import { Composition, Rect, Sequence, type VideoSource } from "@smoove/core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Video } from "./index.js";

/** A source that loads when the test says so, and drops its callbacks on destroy. */
function slowSource() {
  const readyCbs = new Set<() => void>();
  let settle: { resolve: () => void; reject: (err: Error) => void };
  const loading = new Promise<void>((resolve, reject) => {
    settle = { resolve, reject };
  });
  const noop = () => {};
  const state = {
    isReady: false,
    /** Ends the seeks that wait. `null` lets every seek pass at once. */
    seeks: null as Array<{ resolve: () => void; reject: (err: Error) => void }> | null,
    /** Keep calling back after a destroy, as a careless custom source might. */
    careless: false,
  };
  const source = {
    load: () => loading,
    element: null,
    naturalWidth: 64,
    naturalHeight: 48,
    duration: 1,
    currentTime: 0,
    get isReady() {
      return state.isReady;
    },
    seek: vi.fn(() =>
      state.seeks
        ? new Promise<void>((resolve, reject) => state.seeks?.push({ resolve, reject }))
        : Promise.resolve(),
    ),
    play: () => Promise.resolve(),
    pause: noop,
    setMuted: noop,
    setVolume: noop,
    setPlaybackRate: noop,
    onReady(cb: () => void) {
      if (state.isReady) {
        cb();
        return noop;
      }
      readyCbs.add(cb);
      return () => readyCbs.delete(cb);
    },
    onFrame: () => noop,
    destroy: vi.fn(() => {
      if (state.careless) return;
      readyCbs.clear();
      settle.reject(new Error("Input has been disposed."));
    }),
  } satisfies VideoSource;
  return {
    source,
    state,
    finish() {
      state.isReady = true;
      for (const cb of [...readyCbs]) cb();
      settle.resolve();
    },
    fail: () => settle.reject(new Error("no such file")),
  };
}

let n = 0;
function setup() {
  const comp = new Composition({
    id: `destroy-${n++}`,
    width: 64,
    height: 48,
    fps: 30,
    durationInFrames: 20,
    mode: "rendering",
  });
  const seq = new Sequence();
  comp.add(seq);
  const sources: Array<ReturnType<typeof slowSource>> = [];
  const add = () => {
    const slow = slowSource();
    sources.push(slow);
    const sourceFactory = () => {
      // The first call gets the source above. A resume asks for another one.
      if (slow.source.destroy.mock.calls.length === 0) return slow.source;
      sources.push(slowSource());
      return (sources.at(-1) as typeof slow).source;
    };
    const video = new Video({ src: "slow.mp4", width: 64, height: 48, sourceFactory });
    seq.add(video);
    return { ...slow, video };
  };
  return { comp, seq, add, sources };
}

/** Let everything that is already settled run. */
const settled = () => new Promise((resolve) => setTimeout(resolve, 5));

/** Whether a frame is done without anything else happening. */
async function isDone(frame: Promise<void>): Promise<boolean> {
  let done = false;
  frame.then(
    () => (done = true),
    () => {},
  );
  await settled();
  return done;
}

const crash = vi.fn();
const logged = vi.fn();
beforeEach(() => {
  logged.mockClear();
  vi.spyOn(console, "error").mockImplementation(logged);
  process.on("unhandledRejection", crash);
});
afterEach(async () => {
  await settled();
  process.off("unhandledRejection", crash);
  vi.restoreAllMocks();
  expect(crash).not.toHaveBeenCalled();
});

it("finishes the frame when the video is destroyed while it loads", async () => {
  const { comp, add } = setup();
  const { video } = add();
  const frame = comp.renderFrame(0);
  expect(await isDone(frame)).toBe(false);
  video.destroy();
  expect(await isDone(frame)).toBe(true);
  expect(await isDone(comp.renderFrame(1))).toBe(true);
});

it("finishes every frame that waits, also when a parent is destroyed", async () => {
  const { comp, seq, add } = setup();
  add();
  const frames = [comp.renderFrame(0), comp.renderFrame(0), comp.renderFrame(1)];
  seq.destroy();
  for (const frame of frames) expect(await isDone(frame)).toBe(true);
});

it("finishes the frame when the video is destroyed during a seek", async () => {
  const { comp, add } = setup();
  const { video, finish, state } = add();
  finish();
  state.seeks = [];
  const frame = comp.renderFrame(3);
  await vi.waitFor(() => expect(state.seeks).toHaveLength(1));
  expect(await isDone(frame)).toBe(false);
  video.destroy();
  expect(await isDone(frame)).toBe(true);
  // The seek ends late, and nobody may trip over it.
  state.seeks[0]?.reject(new Error("lost the server"));
  expect(await isDone(comp.renderFrame(4))).toBe(true);
});

it("finishes the frame when the video has left its range before the destroy", async () => {
  const { comp, add, seq } = setup();
  const { video } = add();
  const frame = comp.renderFrame(0);
  seq._kmDuration = 5;
  comp.setFrame(10);
  video.destroy();
  expect(await isDone(frame)).toBe(true);
});

it("can be destroyed after it loaded, and twice", async () => {
  const { comp, add } = setup();
  const { video, finish } = add();
  finish();
  await comp.renderFrame(0);
  video.destroy();
  video.destroy();
  await comp.renderFrame(1);
});

it.each([
  "finishes",
  "fails",
] as const)("ignores a load that %s after the destroy", async (ending) => {
  const { comp, add } = setup();
  const { video, source, state, finish, fail } = add();
  state.careless = true;
  const frame = comp.renderFrame(0);
  await settled();
  video.destroy();
  await frame;
  const layout = vi.spyOn(video, "_layoutImage");
  ending === "finishes" ? finish() : fail();
  await settled();
  expect(source.seek).not.toHaveBeenCalled();
  if (ending === "fails") expect(layout).not.toHaveBeenCalled();
  await comp.renderFrame(1);
  expect(logged).not.toHaveBeenCalled();
});

it("keeps waiting for the other videos on the frame", async () => {
  const { comp, add } = setup();
  const gone = add();
  const stays = add();
  const frame = comp.renderFrame(0);
  gone.video.destroy();
  expect(await isDone(frame)).toBe(false);
  stays.finish();
  expect(await isDone(frame)).toBe(true);
});

it("still fails the frame when another video can't be loaded", async () => {
  const { comp, add } = setup();
  const gone = add();
  const broken = add();
  const frame = comp.renderFrame(0);
  gone.video.destroy();
  broken.fail();
  await expect(frame).rejects.toThrow("no such file");
  expect(logged).toHaveBeenCalledTimes(1);
});

it("waits for the new video when one replaces another that still loads", async () => {
  const { comp, seq, add } = setup();
  const old = add();
  const first = comp.renderFrame(0);
  old.video.destroy();
  const next = add();
  await first;
  const second = comp.renderFrame(1);
  expect(await isDone(second)).toBe(false);
  next.finish();
  expect(await isDone(second)).toBe(true);
  expect(seq.getChildren()).toEqual([next.video]);
});

it("renders after a suspend during the load, and waits again after the resume", async () => {
  const { comp, seq, add, sources } = setup();
  seq.add(new Rect({ width: 4, height: 4 }));
  add();
  const frame = comp.renderFrame(0);
  comp.suspend();
  expect(await isDone(frame)).toBe(true);
  expect(await isDone(comp.renderFrame(1))).toBe(true);
  // The frame didn't open the file again, and dropping it is no failure.
  expect(sources).toHaveLength(1);
  expect(logged).not.toHaveBeenCalled();
  comp.resume();
  expect(sources).toHaveLength(2);
  const resumed = comp.renderFrame(2);
  expect(await isDone(resumed)).toBe(false);
  sources[1]?.finish();
  expect(await isDone(resumed)).toBe(true);
  expect(sources[1]?.source.seek).toHaveBeenCalled();
});

it("leaves a video that failed to load alone while suspended", async () => {
  const { comp, add, sources } = setup();
  const { fail } = add();
  const frame = comp.renderFrame(0);
  fail();
  await expect(frame).rejects.toThrow("no such file");
  comp.suspend();
  await comp.renderFrame(1);
  expect(sources).toHaveLength(1);
  comp.resume();
  expect(sources).toHaveLength(2);
});
