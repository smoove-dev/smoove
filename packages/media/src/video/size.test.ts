import { Block, setDefaultVideoSourceFactory, type VideoSource } from "@smoove/core";
import Konva from "konva";
import { beforeAll, describe, expect, it } from "vitest";
import { Video } from "./index.js";

/** A source that never loads: sizing doesn't need frames. */
function stubSource(): VideoSource {
  const noop = () => {};
  return {
    load: () => new Promise<void>(noop),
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

beforeAll(() => {
  setDefaultVideoSourceFactory(stubSource);
});

describe("Video sizing", () => {
  it("video honours width()", () => {
    const row = new Block({ width: 1280, flexDirection: "row", alignItems: "flex-start" });
    const video = new Video({ src: "clip.mp4", height: 90 });
    row.add(video);
    video.width("50%");
    expect(video.width()).toBe(640);
  });

  it("turns around the drawn frame when it has no full size", () => {
    let ready = () => {};
    const element = Object.assign(Konva.Util.createCanvasElement(), { width: 80, height: 40 });
    const source: VideoSource = {
      ...stubSource(),
      ...{ element, naturalWidth: 80, naturalHeight: 40, isReady: true },
      onReady: (fn) => {
        ready = fn;
        return () => {};
      },
    };
    const make = (size: object) =>
      new Video({
        ...{ src: "clip.mp4", sourceFactory: () => source, x: 100, y: 100 },
        ...{ origin: "center" as const, scaleX: 2, scaleY: 2, ...size },
      });
    for (const size of [{}, { width: 200 }]) {
      const video = make(size);
      video.getAbsoluteTransform(); // kept from before the frame's size was known
      ready();
      expect(video.getAbsoluteTransform().point({ x: 40, y: 20 })).toEqual({ x: 140, y: 120 });
    }
  });
});
