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

let n = 0;
/** A composition with a broken video from frame 10 on. */
function setup() {
  const comp = new Composition({
    id: `load-failure-${n++}`,
    width: 64,
    height: 48,
    fps: 30,
    durationInFrames: 20,
    mode: "rendering",
  });
  const seq = new Sequence({ from: 10, durationInFrames: 10 });
  const video = new Video({ src: "gone.mp4", width: 64, height: 48, sourceFactory: brokenSource });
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
