import Konva from "konva";
import { describe, expect, it } from "vitest";
import { Composition } from "../engine/composition.js";
import { Sequence } from "../engine/sequence.js";
import { Block } from "../layout/block.js";
import { Flex } from "../layout/flex/flex.js";
import { Image } from "../layout/image.js";
import { Rect } from "../layout/shapes.js";
import { Text } from "../layout/text/text.js";
import { isContentNode, layoutSweep } from "./layout.js";
import { sweepContext } from "./purity.js";

let n = 0;
function makeComp(width = 640, height = 360): { comp: Composition; seq: Sequence } {
  n += 1;
  const comp = new Composition({
    id: `layout-t${n}`,
    fps: 30,
    durationInFrames: 30,
    width,
    height,
  });
  const seq = new Sequence({ from: 0, durationInFrames: 30 });
  comp.add(seq);
  return { comp, seq };
}

const LONG = "The quick brown fox jumps over the lazy dog, again and again";
const codes = (comp: Composition) => new Set(layoutSweep(sweepContext(comp)).map((h) => h.code));

describe("layoutSweep", () => {
  it("finds text cut by an ellipsis", () => {
    const { comp, seq } = makeComp();
    seq.add(
      new Text({ name: "title", text: LONG, fontSize: 24, width: 120, wrap: "none", x: 20, y: 20 }),
    );
    const hits = layoutSweep(sweepContext(comp));
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((h) => h.code === "layout/text-ellipsis")).toBe(true);
    expect(hits[0]?.details).toMatchObject({ full: LONG });
  });

  it("calls a silent trim an overflow", () => {
    const { comp, seq } = makeComp();
    seq.add(
      new Text({
        text: LONG,
        fontSize: 24,
        width: 120,
        wrap: "none",
        ellipsis: false,
        x: 20,
        y: 20,
      }),
    );
    expect(codes(comp)).toEqual(new Set(["layout/text-overflow"]));
  });

  it("finds text running past its Block's content box", () => {
    const { comp, seq } = makeComp();
    const card = new Block({
      x: 20,
      y: 20,
      width: 200,
      height: 80,
      padding: 20,
      flexDirection: "column",
    });
    card.add(
      new Text({
        text: "Wider than the card can hold",
        fontSize: 24,
        wrap: "none",
        ellipsis: false,
        width: 400,
      }),
    );
    seq.add(card);
    expect(codes(comp)).toContain("layout/text-overflow");
  });

  it("finds text half off the canvas, and lets a rect bleed", () => {
    const { comp, seq } = makeComp();
    seq.add(new Text({ name: "edge", text: "Edge", fontSize: 48, x: 600, y: 20 }));
    seq.add(new Konva.Rect({ x: 600, y: 200, width: 200, height: 50, fill: "#333" }));
    const hits = layoutSweep(sweepContext(comp));
    expect(new Set(hits.map((h) => h.code))).toEqual(new Set(["layout/off-canvas"]));
    expect(hits.every((h) => h.node?.name() === "edge")).toBe(true);
  });

  it("finds content outside the vertical safe zone, on a vertical canvas only", () => {
    const tall = makeComp(1080, 1920);
    tall.seq.add(new Text({ text: "Low", fontSize: 48, x: 200, y: 1700 }));
    expect(codes(tall.comp)).toEqual(new Set(["layout/safe-zone"]));

    const wide = makeComp(1920, 1080);
    wide.seq.add(new Text({ text: "Low", fontSize: 48, x: 200, y: 900 }));
    expect(codes(wide.comp).size).toBe(0);
  });

  it("judges only the part a clipped Block shows", () => {
    const run = (
      overflow: "visible" | "hidden",
      block: Record<string, unknown>,
      [width, height]: [number, number] = [640, 360],
    ) => {
      const { comp, seq } = makeComp(width, height);
      const card = new Block({ x: 20, y: 20, width: 600, height: 320, overflow, ...block });
      const inner = new Flex({ flexShrink: 0 });
      inner.add(new Image({ src: photo(), width: 800, height: 600, flexShrink: 0 }));
      card.add(inner);
      seq.add(card);
      return codes(comp);
    };
    expect(run("visible", {})).toContain("layout/off-canvas");
    expect(run("hidden", {}).size).toBe(0);
    // The Block itself runs off the canvas, and what it shows does too.
    expect(run("hidden", { x: 100 })).toContain("layout/off-canvas");
    // Only the border is past the edge.
    expect(run("hidden", { width: 630, borderSize: 10 }).size).toBe(0);
    // Turned a quarter, the Block's box is on the canvas at x 20..340.
    expect(run("hidden", { x: 340, y: 20, width: 320, height: 320, rotation: 90 }).size).toBe(0);
    const safe = { x: 100, y: 200, width: 600, height: 500 };
    expect(run("visible", { ...safe, y: 1200 }, [1080, 1920])).toContain("layout/safe-zone");
    expect(run("hidden", { ...safe, y: 1000 }, [1080, 1920]).size).toBe(0);
    expect(run("hidden", { ...safe, y: 1200 }, [1080, 1920])).toContain("layout/safe-zone");
  });

  it("ignores an empty Text and a zero-width Image", () => {
    const { comp, seq } = makeComp();
    seq.add(new Text({ text: "", fontSize: 24, x: 630, y: 20 }));
    seq.add(new Image({ x: 700, y: 20, width: 0, height: 40 }));
    expect(layoutSweep(sweepContext(comp))).toEqual([]);
  });
});

/** A loaded 400 by 300 picture, the shape `Image` gets from its loader. */
function photo(width = 400, height = 300) {
  const canvas = Konva.Util.createCanvasElement();
  canvas.width = width;
  canvas.height = height;
  return Object.assign(canvas, { naturalWidth: width, naturalHeight: height });
}

describe("stretched pictures", () => {
  const stretched = (comp: Composition) =>
    layoutSweep(sweepContext(comp)).filter((h) => h.code === "layout/stretched");

  it("finds a picture filled into a box of another shape", () => {
    const { comp, seq } = makeComp();
    seq.add(new Image({ src: photo(), objectFit: "fill", x: 20, y: 20, width: 150, height: 300 }));
    const hits = stretched(comp);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0]?.details).toMatchObject({ source: { width: 400, height: 300 } });
  });

  it("leaves cover, contain, and a fill that keeps the shape alone", () => {
    const { comp, seq } = makeComp();
    seq.add(new Image({ src: photo(), objectFit: "cover", x: 20, y: 20, width: 150, height: 300 }));
    seq.add(
      new Image({ src: photo(), objectFit: "contain", x: 200, y: 20, width: 150, height: 300 }),
    );
    seq.add(new Image({ src: photo(), objectFit: "fill", x: 400, y: 20, width: 200, height: 150 }));
    expect(stretched(comp)).toEqual([]);
  });

  it("finds a picture scaled more on one side than the other", () => {
    const { comp, seq } = makeComp();
    const group = new Konva.Group({ x: 20, y: 20, scaleX: 1, scaleY: 1.4 });
    group.add(new Image({ src: photo(), width: 200, height: 150 }));
    seq.add(group);
    expect(stretched(comp).length).toBeGreaterThan(0);
  });

  it("leaves a scene squeezed by a transition on its layer alone", () => {
    const { comp, seq } = makeComp();
    seq.add(new Image({ src: photo(), x: 20, y: 20, width: 200, height: 150 }));
    seq.scaleX(0.3);
    expect(stretched(comp)).toEqual([]);
  });

  it("finds a raw Konva.Image sized off its source's shape", () => {
    const { comp, seq } = makeComp();
    seq.add(new Konva.Image({ image: photo(), x: 20, y: 20, width: 100, height: 300 }));
    expect(stretched(comp).length).toBeGreaterThan(0);
  });
});

describe("isContentNode", () => {
  class Caption extends Text {}
  it("knows content from decoration", () => {
    expect(isContentNode(new Text({ text: "a" }))).toBe(true);
    expect(isContentNode(new Caption({ text: "a" }))).toBe(true);
    expect(isContentNode(new Image({ width: 10, height: 10 }))).toBe(true);
    expect(isContentNode(new Rect({ width: 10, height: 10 }))).toBe(false);
    expect(isContentNode(new Block({}))).toBe(false);
  });
});
