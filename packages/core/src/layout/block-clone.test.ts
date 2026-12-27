import Konva from "konva";
import { beforeEach, describe, expect, it } from "vitest";
import { Composition } from "../engine/composition.js";
import { Sequence } from "../engine/sequence.js";
import { Block } from "./block.js";
import { Rect } from "./shapes.js";

const BLUE = "#0000ff";
const GREEN = "#00ff00";
const RED = "#ff0000";

beforeEach(() => {
  Konva.pixelRatio = 1;
});

function draw(...nodes: Konva.Group[]) {
  const comp = new Composition({
    id: "clone",
    width: 300,
    height: 100,
    fps: 30,
    durationInFrames: 10,
  });
  const seq = new Sequence();
  seq.add(...nodes);
  comp.add(seq);
  comp.setFrame(0);
  const ctx = comp.captureCanvas().getContext("2d") as CanvasRenderingContext2D;
  return (x: number, y: number) => {
    const [r = 0, g = 0, b = 0, a = 0] = ctx.getImageData(x, y, 1, 1).data;
    if (a === 0) return "transparent";
    return `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
  };
}

const box = { width: 100, height: 100, background: BLUE, borderSize: 10, borderColor: GREEN };

describe("Block.clone()", () => {
  it("keeps its own background and border when the original changes", () => {
    const a = new Block(box);
    const b = a.clone({ x: 150 });
    a.setAttrs({ background: RED, borderColor: RED, borderSize: 40, width: 40 });
    const at = draw(a, b);
    expect(at(200, 50)).toBe(BLUE);
    expect(at(155, 50)).toBe(GREEN);
    expect(at(170, 50)).toBe(BLUE);
    expect(at(245, 50)).toBe(GREEN);
  });

  it("follows its own changes", () => {
    const b = new Block(box).clone({ x: 150 });
    b.setAttrs({ background: RED, borderColor: BLUE, width: 50 });
    const at = draw(b);
    expect(at(175, 50)).toBe(RED);
    expect(at(155, 50)).toBe(BLUE);
    expect(at(230, 50)).toBe("transparent");
  });

  it("paints a see-through background once", () => {
    const a = new Block({ width: 100, height: 100, background: "rgba(0,0,255,0.5)" });
    const b = a.clone({ x: 150 });
    expect(b.getChildren()).toHaveLength(a.getChildren().length);
  });

  it("copies its children, also from inside a cloned Group", () => {
    const group = new Konva.Group();
    const a = new Block({ ...box, borderSize: 0, overflow: "hidden" });
    a.add(new Rect({ width: 150, height: 40, flexShrink: 0, fill: RED }));
    group.add(a);
    const copy = group.clone({ x: 150 });
    a.setAttr("background", GREEN);
    const at = draw(copy);
    expect(at(200, 20)).toBe(RED);
    expect(at(270, 20)).toBe("transparent");
    expect(at(200, 80)).toBe(BLUE);
  });
});
