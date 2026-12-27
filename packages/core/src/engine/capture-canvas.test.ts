import Konva from "konva";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Composition } from "./composition.js";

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
