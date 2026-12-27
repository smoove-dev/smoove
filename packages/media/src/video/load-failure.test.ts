import { Composition, Sequence, type VideoSource } from "@smoove/core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Video } from "./index.js";

/** A custom source whose file can't be loaded: it never gets ready. */
function brokenSource(): VideoSource {
  const noop = () => {};
  return {
    load: (src: string) => Promise.reject(new Error(`no such file: ${src}`)),
    element: null,
    naturalWidth: 0,
    naturalHeight: 0,
    duration: 0,
    currentTime: 0,
    isReady: false,
    seek: () => Promise.resolve(),
    play: () => Promise.resolve(),
    pause: noop,
    setMuted: noop,
    setVolume: noop,
    setPlaybackRate: noop,
    onReady: () => noop,
    onFrame: () => noop,
    destroy: noop,
  };
}

/** A custom source that loads, and whose seeks fail until `state.lost` is off. */
function lostSource(state: { lost: boolean }): VideoSource {
  return {
    ...brokenSource(),
    load: () => Promise.resolve(),
    isReady: true,
    seek: () => (state.lost ? Promise.reject(new Error("lost the server")) : Promise.resolve()),
  };
}

let n = 0;
/** A composition with a broken video from frame 10 on. */
function setup(sourceFactory = brokenSource) {
  const comp = new Composition({
    id: `load-failure-${n++}`,
    width: 64,
    height: 48,
    fps: 30,
    durationInFrames: 20,
    mode: "rendering",
  });
  const seq = new Sequence({ from: 10, durationInFrames: 10 });
  const video = new Video({ src: "gone.mp4", width: 64, height: 48, sourceFactory });
  seq.add(video);
  comp.add(seq);
  return { comp, video };
}

// `Video` logs the failure too.
beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => {}));
afterEach(() => void vi.restoreAllMocks());

it("fails the frames that show the video, every time, and no others", async () => {
  const { comp } = setup();
  await comp.renderFrame(9);
  await expect(comp.renderFrame(10)).rejects.toThrow("no such file: gone.mp4");
  await comp.renderFrame(9);
  await expect(comp.renderFrame(10)).rejects.toThrow("no such file: gone.mp4");
  await comp.renderFrame(0);
});

it("fails the frame when a later sequence hides the video", async () => {
  const { comp, video } = setup();
  const later = new Sequence();
  later.register(({ frame }) => video.visible(frame !== 10));
  comp.add(later);
  await expect(comp.renderFrame(10)).rejects.toThrow("no such file: gone.mp4");
});

it("fails the frame when a seek fails, until it works again", async () => {
  const state = { lost: true };
  const { comp } = setup(() => lostSource(state));
  await expect(comp.renderFrame(10)).rejects.toThrow("lost the server");
  await expect(comp.renderFrame(10)).rejects.toThrow("lost the server");
  await comp.renderFrame(9);
  state.lost = false;
  await comp.renderFrame(10);
});

it("fails every render that waits for the same seek", async () => {
  const seeks: Array<(err: Error) => void> = [];
  const { comp } = setup(() => ({
    ...lostSource({ lost: true }),
    seek: () => new Promise((_, reject) => seeks.push(reject)),
  }));
  comp.setFrame(10);
  const renders = [comp.renderFrame(10), comp.renderFrame(10)];
  await vi.waitFor(() => expect(seeks.length).toBeGreaterThan(0));
  for (const reject of seeks) reject(new Error("lost the server"));
  for (const render of renders) await expect(render).rejects.toThrow("lost the server");
});

it("loads the video again on the next render after a failed load", async () => {
  let loads = 0;
  const { comp } = setup(() =>
    loads++ === 0 ? brokenSource() : { ...lostSource({ lost: false }) },
  );
  await expect(comp.renderFrame(10)).rejects.toThrow("no such file: gone.mp4");
  await comp.renderFrame(10);
  await comp.renderFrame(11);
  expect(loads).toBe(2);
});
