import { fileURLToPath } from "node:url";
import Konva from "konva";
import { FontLibrary } from "skia-canvas";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Flex } from "../layout/flex/flex.js";
import { Image } from "../layout/image.js";
import { Rect } from "../layout/shapes.js";
import { Font } from "../layout/text/font.js";
import { Text } from "../layout/text/text.js";
import { Clip } from "./clip.js";
import { Composition } from "./composition.js";
import type { LoadedImage } from "./runtime-defaults.js";
import { Sequence } from "./sequence.js";

const LORA = fileURLToPath(new URL("../test/fixtures/lora-400-normal.woff2", import.meta.url));

function bitmap(width: number, height: number): LoadedImage {
  const canvas = Konva.Util.createCanvasElement();
  canvas.width = width;
  canvas.height = height;
  Object.defineProperty(canvas, "naturalWidth", { value: width });
  Object.defineProperty(canvas, "naturalHeight", { value: height });
  return canvas as unknown as LoadedImage;
}

/** An unsized 60x40 image that loads when the test says so. */
function lateImage() {
  let load = () => {};
  const image = new Image({
    src: "a",
    loader: () =>
      new Promise((resolve) => {
        load = () => resolve(bitmap(60, 40));
      }),
  });
  return { image, load: () => load() };
}

function composition(): Composition {
  return new Composition({ id: "t", width: 200, height: 100, fps: 30, durationInFrames: 20 });
}

const row = () => new Flex({ width: 200, height: 100, flexDirection: "row" });
const box = () => new Rect({ width: 20, height: 20, fill: "blue" });

beforeEach(() => {
  // What a server renderer sets before anything is constructed.
  vi.stubGlobal("__KONVA_MOTION_RENDERING__", true);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("a size that is only known once a frame has waited", () => {
  it("lays out the first frame that shows an image with the image's size", async () => {
    const comp = composition();
    const seq = new Sequence({ from: 8 });
    const flex = row();
    const { image, load } = lateImage();
    const rect = box();
    flex.add(image, rect);
    seq.add(flex);
    comp.add(seq);

    const frame = comp.renderFrame(8);
    load();
    await frame;
    // Read raw: `width()` would lay out by itself.
    expect([rect.attrs.x, image.attrs.width, image.attrs.height]).toEqual([60, 60, 40]);
    const [r, g, b] = comp.captureCanvas().getContext("2d")?.getImageData(70, 10, 1, 1)
      .data as Uint8ClampedArray;
    expect([r, g, b]).toEqual([0, 0, 255]);
  });

  it("does so in nested clips, and in the layout around them", async () => {
    const comp = composition();
    const seq = new Sequence();
    const outer = new Clip({ from: 2 });
    const inner = new Clip({ from: 2 });
    const flex = row();
    const { image, load } = lateImage();
    const rect = box();
    flex.add(image, rect);
    inner.add(flex);
    outer.add(inner);
    seq.add(outer);
    comp.add(seq);

    const frame = comp.renderFrame(5);
    load();
    await frame;
    expect(rect.attrs.x).toBe(60);
  });

  it("lays out text in a font that loads during the frame", async () => {
    const build = (family: string) => {
      const comp = composition();
      const seq = new Sequence();
      const font = new Font({ family, faces: [{ src: LORA }] });
      // Core has no font loader for Node of its own.
      Object.assign(font, {
        loadFace: async () => {
          await new Promise((resolve) => setTimeout(resolve, 5));
          FontLibrary.use(family, [LORA]);
        },
      });
      const flex = row();
      const rect = box();
      flex.add(new Text({ text: "Hello wide world", fontSize: 20, font }), rect);
      seq.add(font, flex);
      comp.add(seq);
      return { comp, rect };
    };
    const { comp, rect } = build("LateSizeFont");
    await comp.renderFrame(0);
    const first = rect.attrs.x;
    await comp.renderFrame(1);
    expect(first).toBe(rect.attrs.x);
  });

  it("runs each updater once per frame, also one that adds nodes", async () => {
    const comp = composition();
    const seq = new Sequence();
    const flex = row();
    const { image, load } = lateImage();
    const rect = box();
    flex.add(image, rect);
    seq.add(flex);
    const frames: number[] = [];
    seq.register((f) => {
      frames.push(f);
      if (f === 0) flex.add(box());
    });
    comp.add(seq);
    frames.length = 0;
    const before = flex.getChildren().length;

    const frame = comp.renderFrame(0);
    load();
    await frame;
    expect(frames).toEqual([0]);
    expect(flex.getChildren().length).toBe(before + 1);
    expect(
      flex
        .getChildren()
        .map((n) => n.attrs.x)
        .slice(0, 3),
    ).toEqual([0, 60, 80]);
  });

  it("leaves a layout alone that didn't change while the frame waited", async () => {
    const comp = composition();
    const seq = new Sequence();
    const flex = row();
    const rect = box();
    flex.add(rect);
    seq.add(flex);
    const later = new Sequence();
    later.register(() => {
      rect.x(33);
      const handle = comp.delayRender();
      setTimeout(() => comp.continueRender(handle), 1);
    });
    comp.add(seq);
    comp.add(later);
    const layout = vi.spyOn(flex, "_kmComputeLayout");
    await comp.renderFrame(3);
    expect(layout).toHaveBeenCalledTimes(1);
    expect(rect.attrs.x).toBe(33);
  });

  it("doesn't lay out a frame twice when it waited for nothing", async () => {
    const comp = composition();
    const seq = new Sequence();
    const flex = row();
    flex.add(box());
    seq.add(flex);
    comp.add(seq);
    const layout = vi.spyOn(flex, "_kmComputeLayout");
    await comp.renderFrame(3);
    expect(layout).toHaveBeenCalledTimes(1);
  });
});
