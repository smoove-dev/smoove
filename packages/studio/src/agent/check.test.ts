import "konva/skia-backend";
import { Composition, Rect, Sequence } from "@smoove/core";
import Konva from "konva";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { answerCheck } from "./check.js";

beforeEach(() => {
  vi.stubGlobal("document", { createElement: () => Konva.Util.createCanvasElement() });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function failExports(name: string): void {
  const proto = Object.getPrototypeOf(Konva.Util.createCanvasElement());
  vi.spyOn(proto, "toDataURL").mockImplementation(() => {
    const err = new Error("Tainted canvases may not be exported.");
    err.name = name;
    throw err;
  });
}

/** Five still seconds, which the motion group reports as frozen. */
function still(): Composition {
  const comp = new Composition({
    id: "still",
    fps: 30,
    durationInFrames: 150,
    width: 200,
    height: 100,
  });
  const seq = new Sequence();
  seq.add(new Rect({ width: 50, height: 50, fill: "white" }));
  comp.add(seq);
  return comp;
}

const PARAMS = { groups: ["motion"], images: true } as never;

describe("answerCheck with images on a tainted frame", () => {
  it("keeps the finding and says why it has no image", async () => {
    failExports("SecurityError");
    const result = await answerCheck("still", still(), [], PARAMS);
    expect(result.findings.map((f) => f.code)).toEqual(["motion/frozen"]);
    expect(result.findings[0]?.message).toMatch(/No image: .*cross-origin/);
    expect(result.images).toBeUndefined();
  });

  it("lets any other error through", async () => {
    failExports("Error");
    await expect(answerCheck("still", still(), [], PARAMS)).rejects.toThrow("Tainted canvases");
  });
});
