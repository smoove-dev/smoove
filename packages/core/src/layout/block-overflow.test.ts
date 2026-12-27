import Konva from "konva";
import { shapes as registry } from "konva/lib/Shape.js";
import { beforeEach, describe, expect, it } from "vitest";
import type { EffectFrameContext, SmooveEffect } from "../effects/contract.js";
import { Composition } from "../engine/composition.js";
import type { LoadedImage } from "../engine/runtime-defaults.js";
import { Sequence } from "../engine/sequence.js";
import { Block, type BlockConfig } from "./block.js";
import { Flex } from "./flex/flex.js";
import { Image } from "./image.js";
import { measure } from "./measure.js";
import { Rect } from "./shapes.js";
import { Text } from "./text/text.js";

const RED = "#ff0000";
const BLUE = "#0000ff";
const GREEN = "#00ff00";
const BARE = "transparent";

/** How many shapes Konva still holds for hit testing. */
const shapes = { size: () => Object.keys(registry).length };

beforeEach(() => {
  Konva.pixelRatio = 1;
});

function scene(...nodes: (Konva.Group | Konva.Shape)[]): { comp: Composition; seq: Sequence } {
  const comp = new Composition({
    id: "overflow",
    width: 200,
    height: 200,
    fps: 30,
    durationInFrames: 60,
  });
  const seq = new Sequence();
  comp.add(seq);
  seq.add(...nodes);
  comp.setFrame(0);
  return { comp, seq };
}

function pixels(comp: Composition): Uint8ClampedArray {
  const ctx = comp.captureCanvas().getContext("2d") as CanvasRenderingContext2D;
  return ctx.getImageData(0, 0, 200, 200).data;
}

/** The painted colour at a stage point: `#rrggbb`, or `"transparent"`. */
function at(comp: Composition, x: number, y: number): string {
  const [r = 0, g = 0, b = 0, a = 0] = pixels(comp).slice((y * 200 + x) * 4);
  if (a === 0) return BARE;
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

/** A 100 by 100 Block at (50, 50), its one child far bigger than the box. */
function card(config: BlockConfig = {}): { block: Block; child: Rect } {
  const block = new Block({
    x: 50,
    y: 50,
    width: 100,
    height: 100,
    overflow: "hidden",
    ...config,
  });
  // Negative margins push the child past every edge.
  const child = new Rect({ width: 200, height: 200, margin: -50, flexShrink: 0, fill: RED });
  block.add(child);
  return { block, child };
}

describe("Block overflow", () => {
  it('leaves children unclipped by default and with "visible"', () => {
    for (const config of [{ overflow: undefined }, { overflow: "visible" as const }]) {
      const { comp } = scene(card({ ...config, cornerRadius: 40 }).block);
      expect(at(comp, 30, 100)).toBe(RED);
      expect(at(comp, 52, 52)).toBe(RED);
    }
  });

  it("clips children to the box", () => {
    const { comp } = scene(card().block);
    expect(at(comp, 51, 51)).toBe(RED);
    expect(at(comp, 148, 148)).toBe(RED);
    expect(at(comp, 48, 100)).toBe(BARE);
    expect(at(comp, 151, 100)).toBe(BARE);
    expect(at(comp, 100, 48)).toBe(BARE);
    expect(at(comp, 100, 151)).toBe(BARE);
  });

  it("clips to a circular corner arc, never past the background", () => {
    const { comp } = scene(card({ cornerRadius: 50, background: BLUE }).block);
    const covered = pixels(comp);
    const { comp: bare } = scene(
      new Block({ x: 50, y: 50, width: 100, height: 100, cornerRadius: 50, background: BLUE }),
    );
    const own = pixels(bare);
    let past = 0;
    for (let i = 3; i < own.length; i += 4) {
      // Edge smoothing on Linux rounds one of these pixels to an alpha of 1.
      if (own[i] === 0 && (covered[i] ?? 0) > 1) past++;
    }
    expect(past).toBe(0);
    expect(at(comp, 68, 68)).toBe(RED);
  });

  it("follows each corner's own radius", () => {
    const { comp } = scene(card({ cornerRadius: [40, 0, 0, 0] }).block);
    expect(at(comp, 55, 55)).toBe(BARE);
    expect(at(comp, 147, 52)).toBe(RED);
    expect(at(comp, 52, 147)).toBe(RED);
  });

  it("clips inside the border, which stays whole", () => {
    const { comp } = scene(
      card({ borderSize: 10, borderColor: GREEN, cornerRadius: 30, background: BLUE }).block,
    );
    expect(at(comp, 55, 100)).toBe(GREEN);
    expect(at(comp, 144, 100)).toBe(GREEN);
    expect(at(comp, 100, 55)).toBe(GREEN);
    expect(at(comp, 62, 100)).toBe(RED);
    // The inner corner is an arc of radius 20 (30 less the border), so its
    // diagonal starts 5.9px in from the padding corner at (60, 60).
    expect(at(comp, 63, 63)).not.toBe(RED);
    expect(at(comp, 68, 68)).toBe(RED);
  });

  it("narrows a corner by each edge's own border width", () => {
    const { comp } = scene(
      card({ borderSize: [20, 0, 0, 0], borderColor: GREEN, cornerRadius: 40 }).block,
    );
    // Padding box starts at (50, 70); its top-left corner is 40 wide, 20 tall.
    expect(at(comp, 100, 60)).toBe(GREEN);
    expect(at(comp, 57, 73)).not.toBe(RED);
    expect(at(comp, 57, 83)).toBe(RED);
    // A radius the border swallows leaves a square inner corner.
    const { comp: square } = scene(
      card({ borderSize: 20, borderColor: GREEN, cornerRadius: 10 }).block,
    );
    expect(at(square, 71, 71)).toBe(RED);
  });

  it("leaves no gap between a rounded border and the content", () => {
    const borders: BlockConfig[] = [
      { borderSize: 6, borderColor: GREEN },
      { borderSize: [6, 6, 6, 20], borderColor: GREEN },
      { borderSize: [6, 6, 6, 20], borderColor: [GREEN, "#00fe00", "#00fd00", "#00fc00"] },
    ];
    for (const border of borders) {
      const { comp } = scene(card({ ...border, cornerRadius: 45, background: BLUE }).block);
      const data = pixels(comp);
      let gap = 0;
      for (let i = 0; i < data.length; i += 4) {
        if ((data[i + 2] ?? 0) > 200 && (data[i + 3] ?? 0) > 200) gap++;
      }
      expect(gap).toBe(0);
      expect(at(comp, 100, 100)).toBe(RED);
    }
  });

  it("cuts the background to a corner bigger than half the box", () => {
    const { comp } = scene(card({ cornerRadius: [100, 0, 0, 0], background: BLUE }).block);
    // The arc of radius 100 crosses the diagonal 29px in; Konva's own cap of
    // half the box would put it at 15px.
    expect(at(comp, 70, 70)).toBe(BARE);
    expect(at(comp, 82, 82)).toBe(RED);
  });

  it("scales inner corners that outgrow the padding box, as CSS does", () => {
    const { comp } = scene(
      card({ cornerRadius: [100, 0, 0, 0], borderSize: 10, borderColor: GREEN }).block,
    );
    // A 90px corner in an 80px padding box comes out at 80px, so its arc crosses
    // the diagonal at 83px instead of 86px.
    expect(at(comp, 85, 85)).toBe(RED);
    expect(at(comp, 100, 145)).toBe(GREEN);
  });

  it("keeps each edge's own colour, mitred at the corners", () => {
    const { comp } = scene(
      card({
        borderSize: 10,
        borderColor: [GREEN, BLUE, "#ffff00", "#ff00ff"],
        cornerRadius: 40,
      }).block,
    );
    expect(at(comp, 100, 55)).toBe(GREEN);
    expect(at(comp, 145, 100)).toBe(BLUE);
    expect(at(comp, 100, 145)).toBe("#ffff00");
    expect(at(comp, 55, 100)).toBe("#ff00ff");
    // Either side of the top-left mitre, on the curve.
    expect(at(comp, 73, 59)).toBe(GREEN);
    expect(at(comp, 59, 73)).toBe("#ff00ff");
  });

  it("keeps a dashed border dashed", () => {
    const { comp } = scene(
      card({ borderSize: 10, borderColor: GREEN, borderStyle: "dashed", cornerRadius: 30 }).block,
    );
    const top = new Set<string>();
    for (let x = 85; x < 115; x++) top.add(at(comp, x, 55));
    expect(top).toContain(GREEN);
    expect(top).toContain(BARE);
  });

  it("keeps its own shadow outside the box", () => {
    const shadow = { color: "#000", blur: 0, offsetX: 20, offsetY: 20, opacity: 1 };
    const { comp } = scene(card({ background: BLUE, shadow }).block);
    expect(at(comp, 160, 100)).toBe("#000000");
    expect(at(comp, 100, 160)).toBe("#000000");
    expect(at(comp, 100, 100)).toBe(RED);
  });

  it("follows size, radius, border and overflow as they animate", () => {
    const { block } = card();
    const { comp, seq } = scene(block);
    seq.register((frame) => {
      block.width(100 - frame * 10);
      block.setAttrs({
        cornerRadius: frame === 2 ? 40 : 0,
        borderSize: frame === 3 ? 10 : 0,
        overflow: frame === 4 ? "visible" : "hidden",
      });
    });
    comp.setFrame(1);
    expect(at(comp, 138, 100)).toBe(RED);
    expect(at(comp, 142, 100)).toBe(BARE);
    expect(at(comp, 52, 52)).toBe(RED);
    comp.setFrame(2);
    expect(at(comp, 52, 52)).toBe(BARE);
    comp.setFrame(3);
    expect(at(comp, 55, 100)).not.toBe(RED);
    expect(at(comp, 62, 100)).toBe(RED);
    comp.setFrame(4);
    expect(at(comp, 30, 100)).toBe(RED);
    comp.setFrame(1);
    expect(at(comp, 30, 100)).toBe(BARE);
  });

  it("adds to the node's own clip and clipFunc", () => {
    const own = { x: -20, y: 0, width: 60, height: 100 };
    const clips = [
      { clip: own },
      { clipFunc: (ctx: Konva.Context) => ctx.rect(own.x, own.y, own.width, own.height) },
    ];
    for (const clip of clips) {
      const { comp: open } = scene(card({ ...clip, overflow: "visible" }).block);
      expect(at(open, 35, 100)).toBe(RED);
      expect(at(open, 95, 100)).toBe(BARE);
      const { comp: both } = scene(card(clip).block);
      expect(at(both, 35, 100)).toBe(BARE);
      expect(at(both, 60, 100)).toBe(RED);
      expect(at(both, 95, 100)).toBe(BARE);
    }
  });

  it("intersects nested clipped Blocks and restores the clip for siblings", () => {
    const { block } = card({ width: 60, height: 60, margin: [0, 0, 0, 30] });
    const outer = new Block({ x: 50, y: 50, width: 60, height: 60, overflow: "hidden" });
    outer.add(block);
    const after = new Rect({ x: 0, y: 0, width: 200, height: 20, fill: BLUE });
    const { comp } = scene(outer, after);
    expect(at(comp, 75, 80)).toBe(BARE);
    expect(at(comp, 100, 80)).toBe(RED);
    expect(at(comp, 115, 80)).toBe(BARE);
    expect(at(comp, 190, 10)).toBe(BLUE);
  });

  it("clips in its own rotated and scaled space", () => {
    const { block } = card({ x: 100, y: 60, width: 40, height: 40, rotation: 45, scaleX: 1.5 });
    block.scaleY(1.5);
    const { comp } = scene(block);
    // A 60px square turned 45 degrees: a diamond from (100, 60) to (100, 145).
    expect(at(comp, 100, 66)).toBe(RED);
    expect(at(comp, 100, 138)).toBe(RED);
    expect(at(comp, 65, 66)).toBe(BARE);
    expect(at(comp, 135, 138)).toBe(BARE);
  });

  it("draws nothing at scale 0 and leaves later siblings alone", () => {
    const { block } = card({ background: BLUE, scaleX: 0, scaleY: 0 });
    const after = new Rect({ x: 0, y: 0, width: 200, height: 20, fill: GREEN });
    const { comp } = scene(block, after);
    expect(at(comp, 50, 50)).toBe(BARE);
    expect(at(comp, 100, 100)).toBe(BARE);
    expect(at(comp, 190, 10)).toBe(GREEN);
  });

  it("clips Image, Text and Flex children", () => {
    const bitmap = Konva.Util.createCanvasElement();
    bitmap.width = bitmap.height = 10;
    const ctx = bitmap.getContext("2d") as CanvasRenderingContext2D;
    ctx.fillStyle = RED;
    ctx.fillRect(0, 0, 10, 10);
    Object.defineProperty(bitmap, "naturalWidth", { value: 10 });
    Object.defineProperty(bitmap, "naturalHeight", { value: 10 });
    const flex = new Flex({ width: 160, height: 100, flexShrink: 0 });
    flex.add(new Rect({ width: 160, height: 100, fill: RED }));
    const children = [
      new Image({
        src: bitmap as unknown as LoadedImage as HTMLImageElement,
        width: 160,
        height: 100,
        flexShrink: 0,
        cornerRadius: 1,
      }),
      new Text({ text: "MMMMMMMM", fontSize: 100, width: 600, flexShrink: 0, fill: RED }),
      flex,
    ];
    for (const child of children) {
      for (const overflow of ["visible", "hidden"] as const) {
        const block = new Block({ x: 50, y: 50, width: 100, height: 100, overflow });
        block.add(child);
        const data = pixels(scene(block).comp);
        let past = 0;
        for (let y = 0; y < 200; y++) {
          for (let x = 151; x < 200; x++) if ((data[(y * 200 + x) * 4 + 3] ?? 0) > 0) past++;
        }
        if (overflow === "hidden") expect(past).toBe(0);
        else expect(past).toBeGreaterThan(0);
        child.remove();
      }
    }
  });

  it("hides every child when the border leaves no room", () => {
    const { comp } = scene(card({ borderSize: 50, borderColor: GREEN }).block);
    expect(at(comp, 100, 100)).not.toBe(RED);
    expect(at(comp, 30, 100)).toBe(BARE);
    expect(at(comp, 60, 100)).toBe(GREEN);
  });

  it("clips a cached Block", () => {
    const { block } = card({ cornerRadius: 40 });
    const { comp } = scene(block);
    block.cache();
    expect(at(comp, 100, 100)).toBe(RED);
    expect(at(comp, 48, 100)).toBe(BARE);
    expect(at(comp, 55, 55)).toBe(BARE);
  });

  it("clips hit testing with the drawing", () => {
    const { block, child } = card({ cornerRadius: 40 });
    const { comp, seq } = scene(block);
    const hit = (x: number, y: number) => {
      seq.draw();
      return comp.getIntersection({ x, y });
    };
    expect(hit(100, 100)).toBe(child);
    expect(hit(30, 100)).toBeNull();
    expect(hit(55, 55)).toBeNull();
    block.setAttr("overflow", "visible");
    expect(hit(30, 100)).toBe(child);
  });

  it("clips an effect on a child, and sizes an effect on the Block to its box", () => {
    const seen: EffectFrameContext[] = [];
    const flood: SmooveEffect = {
      _fxEffect: true,
      enabled: () => true,
      passes: (fc) => {
        seen.push(fc);
        return [
          {
            kind: "composite",
            run: (ctx, c) => {
              ctx.fillStyle = GREEN;
              ctx.fillRect(0, 0, c.width, c.height);
            },
          },
        ];
      },
      attach: () => {},
      detach: () => {},
    };
    const inner = card();
    inner.child.effects([flood]);
    const { comp } = scene(inner.block);
    expect(at(comp, 100, 100)).toBe(GREEN);
    expect(at(comp, 48, 100)).toBe(BARE);

    seen.length = 0;
    const outer = card();
    outer.block.effects([flood]);
    pixels(scene(outer.block).comp);
    expect(seen.at(-1)?.contentRect).toMatchObject({ width: 100, height: 100 });
  });

  it("keeps layout and measure() the same, and drops clipped parts from getClientRect()", () => {
    const boxes = (["visible", "hidden"] as const).map((overflow) => {
      const { block, child } = card({ overflow });
      scene(block);
      return { block: measure(block), child: measure(child), client: block.getClientRect() };
    });
    expect(boxes[1]?.block).toEqual(boxes[0]?.block);
    expect(boxes[1]?.child).toEqual(boxes[0]?.child);
    expect(boxes[1]?.child.width).toBe(200);
    expect(boxes[0]?.client.width).toBe(200);
    expect(boxes[1]?.client).toEqual({ x: 50, y: 50, width: 100, height: 100 });
  });

  it("still counts its own shadow in getClientRect()", () => {
    const shadow = { color: "#000", blur: 0, offsetX: 20, offsetY: 20 };
    const { block } = card({ background: BLUE, shadow });
    scene(block);
    expect(block.getClientRect().width).toBeGreaterThanOrEqual(120);
    expect(block.getClientRect({ skipShadow: true }).width).toBe(100);
  });

  it("lays out before reporting its rect or caching", () => {
    const hugging = () => {
      const child = new Rect({ width: 50, height: 50, fill: RED });
      const block = new Block({ overflow: "hidden" });
      block.add(child);
      return { block, child };
    };
    const fresh = hugging();
    expect(fresh.block.getClientRect()).toMatchObject({ width: 50, height: 50 });

    const { block, child } = hugging();
    const { comp } = scene(block);
    child.width(120);
    expect(block.getClientRect().width).toBe(120);
    child.width(150);
    block.cache();
    expect(at(comp, 140, 25)).toBe(RED);
  });

  it("keeps clipping and painting after its children are cleared", () => {
    for (const clear of ["removeChildren", "destroyChildren"] as const) {
      const { block, child } = card({ background: BLUE });
      const { comp } = scene(block);
      block[clear]();
      expect(child.getParent()).toBeNull();
      expect(block.find("Rect")).not.toContain(child);
      comp.setFrame(1);
      expect(at(comp, 100, 100)).toBe(BLUE);
      block.add(new Rect({ width: 200, height: 200, margin: -50, flexShrink: 0, fill: RED }));
      comp.setFrame(2);
      expect(at(comp, 100, 100)).toBe(RED);
      expect(at(comp, 48, 100)).toBe(BARE);
    }
  });

  it("leaves none of its shapes behind when destroyed", () => {
    const before = shapes.size();
    const { block } = card();
    const group = new Konva.Group();
    group.add(block);
    expect(shapes.size()).toBeGreaterThan(before);
    group.destroy();
    expect(shapes.size()).toBe(before);
  });
});
