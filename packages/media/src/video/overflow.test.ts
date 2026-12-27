import { Block, Composition, Sequence, type VideoSource } from "@smoove/core";
import Konva from "konva";
import { describe, expect, it } from "vitest";
import { Video } from "./index.js";

/** A ready source showing one flat red picture. */
function redSource(): VideoSource {
  const noop = () => {};
  const picture = Konva.Util.createCanvasElement();
  picture.width = 160;
  picture.height = 90;
  const ctx = picture.getContext("2d") as CanvasRenderingContext2D;
  ctx.fillStyle = "#ff0000";
  ctx.fillRect(0, 0, 160, 90);
  return {
    load: () => Promise.resolve(),
    element: picture,
    naturalWidth: 160,
    naturalHeight: 90,
    duration: 60,
    currentTime: 0,
    isReady: true,
    seek: () => Promise.resolve(),
    play: () => Promise.resolve(),
    pause: noop,
    setMuted: noop,
    setVolume: noop,
    setPlaybackRate: noop,
    onReady: (cb: () => void) => {
      queueMicrotask(cb);
      return noop;
    },
    onFrame: () => noop,
    destroy: noop,
  };
}

describe("Video in a Block that hides its overflow", () => {
  it("is cut to the Block's rounded corners", async () => {
    const alphaAt = async (overflow: "visible" | "hidden") => {
      const comp = new Composition({
        id: `video-overflow-${overflow}`,
        fps: 30,
        durationInFrames: 10,
        width: 160,
        height: 90,
        mode: "rendering",
      });
      const seq = new Sequence();
      const block = new Block({ width: 160, height: 90, cornerRadius: 45, overflow });
      block.add(
        new Video({ src: "clip.mp4", width: 160, height: 90, sourceFactory: () => redSource() }),
      );
      seq.add(block);
      comp.add(seq);
      await comp.renderFrame(1);
      const ctx = comp.captureCanvas().getContext("2d") as CanvasRenderingContext2D;
      const alpha = (x: number, y: number) => ctx.getImageData(x, y, 1, 1).data[3];
      return { corner: alpha(5, 5), middle: alpha(80, 45) };
    };
    expect(await alphaAt("visible")).toEqual({ corner: 255, middle: 255 });
    expect(await alphaAt("hidden")).toEqual({ corner: 0, middle: 255 });
  });
});
