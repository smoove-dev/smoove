import Konva from "konva";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Composition } from "./composition.js";
import { Sequence } from "./sequence.js";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** How many times a repeat `captureCanvas()` assigns its canvas's width. */
function widthWritesOnRepeat(): number {
  const comp = new Composition({
    id: "capture",
    fps: 30,
    durationInFrames: 10,
    width: 20,
    height: 20,
  });
  const canvas = comp.captureCanvas();
  const set = vi.spyOn(Object.getPrototypeOf(canvas), "width", "set");
  expect(comp.captureCanvas()).toBe(canvas);
  return set.mock.calls.length;
}

describe("captureCanvas scratch canvas", () => {
  it("is resized between captures in a browser, which is what clears a taint", () => {
    // reset() and clearRect() both leave a tainted canvas tainted, so a frame
    // without the cross-origin image would stay unreadable.
    vi.stubGlobal("document", { createElement: () => Konva.Util.createCanvasElement() });
    expect(widthWritesOnRepeat()).toBe(1);
  });

  it("keeps its surface on the server", () => {
    expect(widthWritesOnRepeat()).toBe(0);
  });
});

describe("a Sequence's own canvas", () => {
  function reactivate(): { writes: number; pixel: number[] } {
    const before = Konva.pixelRatio;
    Konva.pixelRatio = 2;
    const comp = new Composition({
      id: "layer",
      fps: 30,
      durationInFrames: 20,
      width: 20,
      height: 20,
    });
    const seq = new Sequence({ from: 0, durationInFrames: 10 });
    seq.add(new Konva.Rect({ x: 10, y: 10, width: 10, height: 10, fill: "rgb(255,0,0)" }));
    comp.add(seq);
    comp.setFrame(15);
    const canvas = seq.getNativeCanvasElement();
    const set = vi.spyOn(Object.getPrototypeOf(canvas), "width", "set");
    comp.setFrame(5);
    const writes = set.mock.contexts.filter((c) => c === canvas).length;
    set.mockRestore();
    // Device pixels: the rect covers 20 to 40 only if the pixel ratio survived.
    const pixel = [...(canvas.getContext("2d")?.getImageData(38, 38, 1, 1).data ?? [])];
    Konva.pixelRatio = before;
    return { writes, pixel };
  }

  it("is resized when the Sequence activates in a browser, and still draws to scale", () => {
    vi.stubGlobal("document", { createElement: () => Konva.Util.createCanvasElement() });
    expect(reactivate()).toEqual({ writes: 1, pixel: [255, 0, 0, 255] });
  });

  it("keeps its surface on the server", () => {
    expect(reactivate()).toEqual({ writes: 0, pixel: [255, 0, 0, 255] });
  });

  it("keeps imageSmoothingEnabled: false when it activates in a browser", () => {
    vi.stubGlobal("document", { createElement: () => Konva.Util.createCanvasElement() });
    const comp = new Composition({
      id: "smoothing",
      fps: 30,
      durationInFrames: 10,
      width: 40,
      height: 20,
    });
    // One black and one white pixel, drawn 20 times larger.
    const source = Konva.Util.createCanvasElement();
    source.width = 2;
    source.height = 1;
    const ctx = source.getContext("2d") as CanvasRenderingContext2D;
    ctx.fillStyle = "rgb(0,0,0)";
    ctx.fillRect(0, 0, 1, 1);
    ctx.fillStyle = "rgb(255,255,255)";
    ctx.fillRect(1, 0, 1, 1);
    const seq = new Sequence({ imageSmoothingEnabled: false });
    seq.add(new Konva.Image({ image: source, width: 40, height: 20 }));
    comp.add(seq);
    const canvas = seq.getNativeCanvasElement();
    const x = Math.round(canvas.width * 0.45);
    const y = Math.round(canvas.height / 2);
    const pixel = canvas.getContext("2d")?.getImageData(x, y, 1, 1).data;
    // Smoothing would blend the two colors here, just left of the edge.
    expect([...(pixel ?? [])]).toEqual([0, 0, 0, 255]);
  });
});
