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
});
