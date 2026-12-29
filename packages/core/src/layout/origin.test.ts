import Konva from "konva";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  Block,
  Circle,
  Clip,
  Composition,
  Flex,
  Group,
  Image,
  Line,
  type Origin,
  Rect,
  Sequence,
  Star,
  Text,
} from "../index.js";
import { layoutVersion } from "./flex/record.js";

function mount(...nodes: (Konva.Group | Konva.Shape)[]) {
  const comp = new Composition({
    id: "origin",
    width: 800,
    height: 600,
    fps: 30,
    durationInFrames: 100,
  });
  const seq = new Sequence();
  seq.add(...nodes);
  comp.add(seq);
  comp.setFrame(1);
  comp.setFrame(2);
  return { comp, seq };
}

/** Where a point of `node`'s own space lands on the stage. */
const at = (node: Konva.Node, x: number, y: number) => node.getAbsoluteTransform().point({ x, y });

function expectPoint(p: { x: number; y: number }, x: number, y: number) {
  expect(p.x).toBeCloseTo(x, 6);
  expect(p.y).toBeCloseTo(y, 6);
}

afterEach(() => vi.restoreAllMocks());

describe("origin", () => {
  it.each<[Origin, number, number]>([
    ["center", 50, 20],
    ["top", 50, 0],
    ["bottom", 50, 40],
    ["left", 0, 20],
    ["right", 100, 20],
    ["top left", 0, 0],
    ["top right", 100, 0],
    ["bottom left", 0, 40],
    ["bottom right", 100, 40],
    [["25%", "50%"], 25, 20],
    [[10, 5], 10, 5],
    [["100%", 8], 100, 8],
    [["-50%", "150%"], -50, 60],
  ])("%j stays put under scale, rotation and skew", (origin, px, py) => {
    const rect = new Rect({ x: 30, y: 70, width: 100, height: 40, origin });
    mount(rect);
    rect.setAttrs({ scaleX: 2, scaleY: 0.5, rotation: 33, skewX: 0.4 });
    expectPoint(at(rect, px, py), 30 + px, 70 + py);
    expect([rect.x(), rect.y()]).toEqual([30, 70]);
  });

  it("changes nothing on a node without scale or rotation", () => {
    const rect = new Rect({ x: 30.3, y: 70.7, width: 99.9, height: 40, origin: "center" });
    mount(rect);
    expect(rect.getAbsoluteTransform().getMatrix()).toEqual([1, 0, 0, 1, 30.3, 70.7]);
  });

  it("matches Konva when unset, and goes back to it when taken off", () => {
    const config = { x: 30, y: 70, width: 100, height: 40, offsetX: 12, rotation: 20, scaleX: 3 };
    const rect = new Rect({ ...config, origin: "center" });
    mount(rect);
    const konva = new Konva.Rect(config).getTransform().getMatrix();
    expect(rect.getTransform().getMatrix()).not.toEqual(konva);
    rect.origin(undefined);
    expect(rect.origin()).toBeUndefined();
    expect(rect.getTransform().getMatrix()).toEqual(konva);
  });

  it("lets offset shift the node without moving the point off its box", () => {
    const rect = new Rect({ x: 200, y: 100, width: 100, height: 40, offsetX: 50, offsetY: 20 });
    rect.origin("bottom right");
    mount(rect);
    expectPoint(at(rect, 0, 0), 150, 80);
    rect.rotation(90);
    rect.scale({ x: 2, y: 2 });
    expectPoint(at(rect, 100, 40), 250, 120);
  });

  it("measures round shapes from their box, not from their centre", () => {
    const circle = new Circle({ x: 100, y: 100, radius: 30, origin: "bottom", scaleY: 0 });
    const star = new Star({
      ...{ x: 300, y: 100, numPoints: 4, innerRadius: 10, outerRadius: 40 },
      ...{ origin: [0, 0] as Origin, scaleX: 2, scaleY: 2 },
    });
    mount(circle, star);
    expect(circle.measure()).toMatchObject({ y: 130, height: 0 });
    const r = star.getSelfRect();
    expect(star.measure()).toMatchObject({ x: 300 + r.x, y: 100 + r.y, width: r.width * 2 });
  });

  it("follows a size that changes after the transform was read", () => {
    const rect = new Rect({ x: 0, y: 0, width: 100, height: 100, origin: "center", scaleX: 2 });
    const circle = new Circle({ x: 0, y: 0, radius: 10, origin: "right", scaleX: 2 });
    const line = new Line({ points: [0, 0, 50, 0], origin: "right", scaleX: 2 });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    mount(rect, circle, line);
    expectPoint(at(rect, 50, 0), 50, 0);
    expectPoint(at(circle, 10, 0), 10, 0);
    expectPoint(at(line, 50, 0), 50, 0);
    rect.width(300);
    circle.radius(40);
    line.points([0, 0, 80, 0]);
    expectPoint(at(rect, 150, 0), 150, 0);
    expectPoint(at(circle, 40, 0), 40, 0);
    expectPoint(at(line, 80, 0), 80, 0);
    // A flat line has no height, and that is no mistake.
    expect(warn).not.toHaveBeenCalled();
  });

  it("carries children along when the container's size changes", () => {
    const inner = new Rect({ width: 40, height: 40 });
    const flex = new Flex({ x: 10, y: 10, origin: "bottom right", scaleX: 0.5, scaleY: 0.5 });
    flex.add(inner);
    const { comp } = mount(flex);
    expectPoint(at(inner, 40, 40), 50, 50);
    inner.width(100);
    comp.setFrame(3);
    expectPoint(at(inner, 100, 40), 110, 50);
  });

  it("follows Text as it grows", () => {
    const text = new Text({ x: 40, y: 40, text: "Hi", fontSize: 30, origin: "right", scaleX: 2 });
    const { comp } = mount(text);
    const before = text.width();
    expectPoint(at(text, before, 0), 40 + before, 40);
    text.setFontSize(60);
    comp.setFrame(3);
    expect(text.width()).toBeGreaterThan(before);
    expectPoint(at(text, text.width(), 0), 40 + text.width(), 40);
  });

  it("takes effect on an Image and a Block", () => {
    const el = Object.assign(Konva.Util.createCanvasElement(), { width: 1, height: 1 });
    const image = new Image({ src: el as never, width: 60, height: 60, origin: "center" });
    const block = new Block({ x: 100, width: 60, height: 60, origin: "center" });
    mount(image, block);
    for (const node of [image, block]) node.scale({ x: 0.5, y: 0.5 });
    expect(image.measure()).toEqual({ x: 15, y: 15, width: 30, height: 30 });
    expect(block.measure()).toEqual({ x: 115, y: 15, width: 30, height: 30 });
  });

  describe("on an Image without a full size", () => {
    const bitmap = (w: number, h: number) =>
      Object.assign(Konva.Util.createCanvasElement(), {
        ...{ width: w, height: h, naturalWidth: w, naturalHeight: h },
      }) as never;

    it.each([{}, { width: 200 }, { height: 10 }])("turns the drawn bitmap: %j", (size) => {
      const image = new Image({ src: bitmap(80, 40), x: 100, y: 100, origin: "center", ...size });
      mount(image);
      expectPoint(at(image, 40, 20), 140, 120);
      image.setAttrs({ scaleX: 3, scaleY: 0.5, rotation: 30 });
      expectPoint(at(image, 40, 20), 140, 120);
    });

    it("picks the size up when the file loads", async () => {
      let done: (img: never) => void = () => {};
      const loader = () => new Promise<never>((resolve) => (done = resolve));
      const image = new Image({ src: "a.png", loader, origin: "center", scaleX: 2, scaleY: 2 });
      mount(image);
      expectPoint(at(image, 0, 0), 0, 0);
      done(bitmap(80, 40));
      await new Promise((resolve) => setTimeout(resolve));
      expectPoint(at(image, 40, 20), 40, 20);
    });

    it("picks the size up when an element it was given loads", () => {
      let loaded = () => {};
      const el = Object.assign(bitmap(0, 0) as unknown as HTMLImageElement, {
        addEventListener: (_type: string, fn: () => void) => (loaded = fn),
      });
      const image = new Image({ src: el, origin: "right", scaleX: 2 });
      mount(image);
      expectPoint(at(image, 0, 0), 0, 0);
      Object.assign(el, { width: 80, height: 40, naturalWidth: 80, naturalHeight: 40 });
      loaded();
      expectPoint(at(image, 80, 0), 80, 0);
    });

    it("lets go of an element that never loads when destroyed", () => {
      const listeners = new Set<unknown>();
      const el = Object.assign(bitmap(0, 0) as unknown as HTMLImageElement, {
        addEventListener: (_type: string, fn: unknown) => listeners.add(fn),
        removeEventListener: (_type: string, fn: unknown) => listeners.delete(fn),
      });
      const group = new Group();
      const image = new Image({ src: el, origin: "center" });
      group.add(image);
      expect(listeners.size).toBeGreaterThan(0);
      group.destroy();
      expect(listeners.size).toBe(0);
    });
  });

  describe("in a Flex", () => {
    const build = (origin?: Origin) => {
      const kids = [
        new Rect({ width: 50, height: 50, origin }),
        new Circle({ radius: 25, origin }),
        new Text({ text: "Label", fontSize: 20, origin }),
        new Block({ width: "20%", height: 30, origin }),
      ];
      const flex = new Flex({ x: 20, y: 30, width: 500, gap: 10, alignItems: "center" });
      flex.add(...(kids as [Rect]));
      return { flex, kids, ...mount(flex) };
    };

    it("leaves every box where layout puts it, at rest and mid-animation", () => {
      const plain = build();
      const pivoted = build("bottom right");
      const boxes = (s: typeof plain) =>
        s.kids.map((k) => [k.x(), k.y(), k.width(), k.height()] as const);
      expect(boxes(pivoted)).toEqual(boxes(plain));
      expect(pivoted.kids.map((k) => k.measure())).toEqual(plain.kids.map((k) => k.measure()));
      for (const k of pivoted.kids) k.setAttrs({ scaleX: 2, rotation: 45 });
      pivoted.comp.setFrame(3);
      expect(boxes(pivoted)).toEqual(boxes(plain));
    });

    it("turns each child around the middle of its slot", () => {
      const { kids, comp } = build("center");
      const middles = kids.map((k) => {
        const m = k.measure();
        return [m.x + m.width / 2, m.y + m.height / 2] as const;
      });
      for (const k of kids) k.setAttrs({ scaleX: 0.25, scaleY: 0.25, rotation: 30 });
      comp.setFrame(3);
      kids.forEach((k, i) => {
        const m = k.measure();
        expectPoint(
          { x: m.x + m.width / 2, y: m.y + m.height / 2 },
          ...(middles[i] as readonly [number, number]),
        );
      });
    });

    it("doesn't run layout when only the origin changes", () => {
      const { flex, kids, comp } = build("center");
      const before = layoutVersion(flex);
      kids[0]?.origin("top");
      comp.setFrame(3);
      expect(layoutVersion(flex)).toBe(before);
    });
  });

  it("paints around the point", () => {
    const rect = new Rect({ x: 40, y: 40, width: 40, height: 40, fill: "#f00", origin: "center" });
    const { comp } = mount(rect);
    rect.scale({ x: 0.5, y: 0.5 });
    comp.setFrame(3);
    const ctx = comp.captureCanvas({ pixelRatio: 1 }).getContext("2d") as CanvasRenderingContext2D;
    const alpha = (x: number, y: number) => ctx.getImageData(x, y, 1, 1).data[3];
    expect([alpha(45, 45), alpha(52, 52), alpha(68, 68), alpha(75, 75)]).toEqual([0, 255, 255, 0]);
  });

  it("keeps getAbsolutePosition where the node sits, and setAbsolutePosition its inverse", () => {
    const rect = new Rect({ x: 30, y: 20, width: 100, height: 40, origin: "center" });
    const group = new Group({ x: 100, y: 100, scaleX: 2 });
    group.add(rect);
    mount(group);
    rect.setAttrs({ rotation: 50, scaleX: 0, scaleY: 0 });
    expectPoint(rect.getAbsolutePosition(), 160, 120);
    expectPoint(rect.getAbsolutePosition(group), 30, 20);
    rect.setAbsolutePosition({ x: 200, y: 150 });
    expectPoint(rect.getAbsolutePosition(), 200, 150);
    expectPoint(rect.position(), 50, 50);
  });

  it("survives clone()", () => {
    const rect = new Rect({ width: 100, height: 40, origin: ["50%", 10], rotation: 90 });
    const copy = rect.clone();
    expect(copy.origin()).toEqual(["50%", 10]);
    expect(copy.getTransform().getMatrix()).toEqual(rect.getTransform().getMatrix());
  });

  it("rejects what it can't read", () => {
    const rect = new Rect({ width: 10, height: 10 });
    for (const bad of ["middle", "10px", ["50", 0], [1], [Number.NaN, 0], { x: 1, y: 2 }]) {
      expect(() => rect.setAttr("origin", bad)).toThrow(/^origin: expected/);
    }
    expect(rect.origin()).toBeUndefined();
  });

  it("rejects a very long string quickly, without repeating it", () => {
    const rect = new Rect({ width: 10, height: 10 });
    const start = performance.now();
    let message = "";
    try {
      rect.setAttr("origin", ["1".repeat(200_000), 0]);
    } catch (err) {
      message = (err as Error).message;
    }
    expect(performance.now() - start).toBeLessThan(1000);
    expect(message).toMatch(/^origin: expected/);
    expect(message.length).toBeLessThan(250);
  });

  it("uses a group's own size, and says so when it has none", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const sized = new Group({ width: 80, height: 60, origin: "center", scaleX: 2, scaleY: 2 });
    const px = new Clip({ x: 10, y: 10, origin: [40, 30], scaleX: 2, scaleY: 2 });
    mount(sized, px);
    expectPoint(at(sized, 40, 30), 40, 30);
    expectPoint(at(px, 40, 30), 50, 40);
    expect(warn).not.toHaveBeenCalled();
    const bare = new Group({ origin: "center", scaleX: 2 });
    mount(bare);
    bare.getAbsoluteTransform();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]?.[0]).toMatch(/without a width and height/);
  });
});
