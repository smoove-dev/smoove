import type Konva from "konva";
import { describe, expect, it } from "vitest";
import { Composition } from "../engine/composition.js";
import { Sequence } from "../engine/sequence.js";
import { Block } from "./block.js";
import { Flex } from "./flex/flex.js";
import type { SizeInput } from "./flex/types.js";
import { Rect } from "./shapes.js";
import { Text } from "./text/text.js";

function stage(node: Konva.Group) {
  const comp = new Composition({
    id: "zero",
    width: 300,
    height: 300,
    fps: 30,
    durationInFrames: 10,
  });
  const seq = new Sequence();
  seq.add(node);
  comp.add(seq);
  comp.setFrame(0);
  const painted = () => {
    const ctx = comp.captureCanvas().getContext("2d") as CanvasRenderingContext2D;
    return ctx.getImageData(0, 0, 300, 300).data.some((v) => v > 0);
  };
  return { comp, seq, painted };
}

const kid = () => new Rect({ width: 200, height: 200, flexShrink: 0, fill: "#ff0000" });

describe("a root sized 0", () => {
  for (const axis of ["width", "height"] as const) {
    it(`paints nothing at the start of a ${axis} reveal`, () => {
      const block = new Block({ width: 200, height: 200, overflow: "hidden" });
      block.add(kid());
      const { comp, seq, painted } = stage(block);
      seq.register((frame) => block[axis](frame * 10));
      comp.setFrame(1);
      expect(block[axis]()).toBe(10);
      expect(painted()).toBe(true);
      comp.setFrame(0);
      expect(block[axis]()).toBe(0);
      expect(painted()).toBe(false);
    });

    it(`takes 0, "0%" and a negative ${axis} as 0, in Flex and Block`, () => {
      for (const size of [0, "0%", -5] as SizeInput[]) {
        for (const root of [new Flex({ [axis]: size }), new Block({ [axis]: size })]) {
          root.add(kid());
          stage(root);
          expect(root[axis]()).toBe(0);
          expect(root[axis === "width" ? "height" : "width"]()).toBe(200);
        }
      }
    });

    it(`still hugs with no ${axis}, or "auto"`, () => {
      for (const size of [undefined, "auto"] as (SizeInput | undefined)[]) {
        const root = new Flex({ [axis]: size });
        root.add(kid());
        stage(root);
        expect(root[axis]()).toBe(200);
      }
      const root = new Flex({ [axis]: 0 });
      root.add(kid());
      stage(root);
      root[axis]("auto");
      expect(root[axis]()).toBe(200);
    });
  }

  it("places children the way a nested container of the same size does", () => {
    for (const flexDirection of ["row", "column", "row-reverse", "column-reverse"] as const) {
      for (const size of [{ width: 0 }, { height: 0 }, { width: 0, height: 0 }]) {
        const build = () => {
          const f = new Flex({ ...size, flexDirection, gap: 5, padding: 4 });
          f.add(
            new Rect({ width: 30, height: 20 }),
            new Text({ text: "Hello world", fontSize: 16 }),
            new Rect({ width: 10, height: 40 }),
          );
          return f;
        };
        const root = build();
        stage(root);
        const nested = build();
        const outer = new Flex({ width: 300, height: 300, alignItems: "flex-start" });
        nested.setAttr("flexShrink", 0);
        outer.add(nested);
        stage(outer);
        const boxes = (f: Flex) =>
          [f, ...f.getChildren()].map((n) => [n.x(), n.y(), n.width(), n.height()]);
        expect(boxes(root)).toEqual(boxes(nested));
      }
    }
  });
});
