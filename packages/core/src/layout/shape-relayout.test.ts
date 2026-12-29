import Konva from "konva";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Composition } from "../engine/composition.js";
import type { LoadedImage } from "../engine/runtime-defaults.js";
import { Sequence } from "../engine/sequence.js";
import { Block } from "./block.js";
import { Flex } from "./flex/flex.js";
import type { FlexConfig } from "./flex/types.js";
import { Image } from "./image.js";
import {
  Arc,
  Circle,
  Ellipse,
  Line,
  Path,
  Rect,
  RegularPolygon,
  Ring,
  Star,
  Wedge,
} from "./shapes.js";

/**
 * Layout writes the size it computed onto a shape's own geometry, such as a
 * circle's radius. The next layout has to start from what the shape was given,
 * or a frame depends on how many layouts ran before it.
 */

type Props = Record<string, unknown>;

const SHAPES: Record<string, (props: Props) => Konva.Shape> = {
  Circle: (p) => new Circle({ radius: 20, ...p }),
  "Circle with a stroke": (p) => new Circle({ radius: 20, stroke: "red", strokeWidth: 6, ...p }),
  Ellipse: (p) => new Ellipse({ radiusX: 30, radiusY: 15, ...p }),
  Ring: (p) => new Ring({ innerRadius: 10, outerRadius: 20, ...p }),
  Star: (p) => new Star({ numPoints: 5, innerRadius: 10, outerRadius: 20, ...p }),
  Triangle: (p) => new RegularPolygon({ sides: 3, radius: 20, ...p }),
  "Hexagon with a stroke": (p) =>
    new RegularPolygon({ sides: 6, radius: 20, stroke: "red", strokeWidth: 6, ...p }),
  "Quarter arc": (p) => new Arc({ innerRadius: 10, outerRadius: 40, angle: 90, ...p }),
  "Wide arc": (p) => new Arc({ innerRadius: 10, outerRadius: 20, angle: 200, ...p }),
  Wedge: (p) => new Wedge({ radius: 20, angle: 60, ...p }),
  Rect: (p) => new Rect(p as never),
  Line: (p) => new Line({ points: [0, 0, 40, 25], stroke: "red", strokeWidth: 4, ...p }),
  Path: (p) => new Path({ data: "M0 0 L40 25", ...p }),
  "Konva.Circle": (p) => new Konva.Circle({ radius: 20, ...p }),
  "Konva.Rect": (p) => new Konva.Rect({ width: 40, height: 25, ...p }),
};

const LAYOUTS: Record<string, { root: FlexConfig; item: Props; percent?: boolean }> = {
  "at its own size": { root: { width: 300, height: 100, alignItems: "flex-start" }, item: {} },
  "growing in a row": { root: { width: 300, height: 100 }, item: { flexGrow: 1 } },
  "growing in a column": {
    root: { width: 100, height: 300, flexDirection: "column", alignItems: "center" },
    item: { flexGrow: 1 },
  },
  "shrinking in a row": { root: { width: 45, height: 100 }, item: { flexShrink: 1 } },
  "shrinking in a hugging column": {
    root: { height: 45, flexDirection: "column", alignItems: "center" },
    item: { flexShrink: 1 },
  },
  stretched: { root: { width: 300, height: 90, alignItems: "stretch" }, item: {} },
  "wrapped and growing": {
    root: { width: 70, flexWrap: "wrap", alignItems: "center" },
    item: { flexGrow: 1 },
  },
  "wrapped in a column": {
    root: { height: 70, flexDirection: "column", flexWrap: "wrap" },
    item: { flexGrow: 1, flexShrink: 1 },
  },
  "half as wide": { root: { width: 300, height: 100 }, item: { width: "50%" }, percent: true },
  "half as wide and high": {
    root: { width: 300, height: 100 },
    item: { width: "50%", height: "50%" },
    percent: true,
  },
};

const isRaw = (name: string) => name.startsWith("Konva.");
const KEYS = ["x", "y", "width", "height", "radius", "outerRadius", "radiusX", "radiusY"];

function geometry(root: Konva.Container): unknown[] {
  return [root, ...root.find(() => true)].map((node) => KEYS.map((key) => node.attrs[key]));
}

/** `shape` and two neighbours, in a card of its own so a change in size shows around it. */
function scene(name: string, layout: string): { root: Flex; box: Flex; shape: Konva.Shape } {
  const { root: config, item } = LAYOUTS[layout] as (typeof LAYOUTS)[string];
  const shape = (SHAPES[name] as (props: Props) => Konva.Shape)(isRaw(name) ? {} : item);
  if (isRaw(name)) shape.setAttrs(item);
  const box = new Flex(config);
  box.add(new Rect({ width: 20, height: 20 }), shape, new Circle({ radius: 8, flexShrink: 1 }));
  const root = new Flex({ flexDirection: "row", alignItems: "center" });
  root.add(box, new Rect({ width: 10, height: 10 }));
  return { root, box, shape };
}

const cases = Object.keys(SHAPES).flatMap((name) =>
  Object.keys(LAYOUTS)
    // Konva's own nodes don't take percentages.
    .filter((layout) => !(isRaw(name) && LAYOUTS[layout]?.percent))
    .map((layout) => [name, layout] as const),
);

describe("laying a shape out again", () => {
  it.each(cases)("changes nothing: %s, %s", (name, layout) => {
    const { root } = scene(name, layout);
    root.computeLayout();
    const first = geometry(root);
    for (let i = 0; i < 3; i++) root.computeLayout();
    expect(geometry(root)).toEqual(first);
  });

  it.each(cases)("gives the same frame played or jumped to: %s, %s", (name, layout) => {
    const make = () => {
      const comp = new Composition({
        id: "shape-relayout",
        width: 400,
        height: 300,
        fps: 30,
        durationInFrames: 20,
      });
      const seq = new Sequence();
      const { root, box } = scene(name, layout);
      const { width, height } = LAYOUTS[layout]?.root as { width?: number; height?: number };
      seq.register((f) => {
        if (width !== undefined) box.width(width * (1 - f / 20));
        if (height !== undefined) box.height(height * (0.4 + f / 20));
      });
      seq.add(root);
      comp.add(seq);
      return { comp, root };
    };
    const played = make();
    const jumped = make();
    for (let f = 1; f <= 12; f++) played.comp.setFrame(f);
    jumped.comp.setFrame(12);
    expect(geometry(played.root)).toEqual(geometry(jumped.root));
    played.comp.destroy();
    jumped.comp.destroy();
  });
});

describe("a shape's own size", () => {
  const row = (shape: Konva.Shape) => {
    const root = new Flex({ width: 300, height: 100, alignItems: "flex-start" });
    root.add(shape);
    root.computeLayout();
    return root;
  };

  it.each([7, 20, 33.3])("keeps a radius of %s exactly when the shape isn't resized", (radius) => {
    const polygons = [3, 5, 6, 7].map((sides) => new RegularPolygon({ sides, radius }));
    const circle = new Circle({ radius });
    for (const shape of [...polygons, circle]) row(shape);
    expect([...polygons, circle].map((shape) => shape.radius())).toEqual(Array(5).fill(radius));
  });

  it("follows a radius that was set, even to the size layout gave it", () => {
    const circle = new Circle({ radius: 10, height: "auto", alignSelf: "stretch", flexGrow: 1 });
    const root = new Flex({ width: 80, height: 80, flexDirection: "column" });
    root.add(circle);
    root.computeLayout();
    expect(circle.radius()).toBe(40);

    circle.radius(40);
    circle.setAttrs({ flexGrow: 0, alignSelf: "flex-start" });
    root.height(200);
    root.computeLayout();
    expect(circle.radius()).toBe(40);
  });

  it("goes back to it when the shape stops growing", () => {
    const ellipse = new Ellipse({ radiusX: 30, radiusY: 15, flexGrow: 1 });
    const root = row(ellipse);
    expect(ellipse.radiusX()).toBe(150);
    ellipse.setAttr("flexGrow", 0);
    root.computeLayout();
    expect(ellipse.radiusX()).toBe(30);
  });

  it("comes along with a clone", () => {
    const ellipse = new Ellipse({ radiusX: 30, radiusY: 15, flexGrow: 1 });
    const card = new Block({ width: 300, height: 100, alignItems: "flex-start" });
    card.add(ellipse);
    card.computeLayout();

    const copy = card.clone();
    const inside = copy.findOne("Ellipse") as Ellipse;
    expect(inside.radiusX()).toBe(150);
    inside.setAttr("flexGrow", 0);
    copy.computeLayout();
    expect(inside.radiusX()).toBe(30);

    const wider = ellipse.clone({ radiusX: 50, flexGrow: 0 }) as Ellipse;
    row(wider);
    expect(wider.radiusX()).toBe(50);
  });
});

describe("an arc whose angle is animated", () => {
  const ANGLES = [
    0,
    1e-300,
    1e-12,
    1e-6,
    0.001,
    0.3,
    ...Array.from({ length: 720 }, (_, i) => (i + 1) / 2),
  ];

  /** The radii of an arc at each angle, and the height it is drawn at. */
  function sweep(config: FlexConfig, props: Props) {
    const arc = new Arc({ innerRadius: 60, outerRadius: 80, angle: 0, ...props });
    const root = new Flex(config);
    root.add(new Rect({ width: 10, height: 0.4 }), arc);
    return ANGLES.map((angle) => {
      arc.angle(angle);
      root.computeLayout();
      const { innerRadius, outerRadius } = arc.attrs;
      return { innerRadius, outerRadius, height: arc.getSelfRect().height };
    });
  }
  const radii = (frames: ReturnType<typeof sweep>) =>
    new Set(frames.map((f) => `${f.innerRadius} ${f.outerRadius}`));

  it.each([
    ["row", { width: 300, height: 200 }],
    ["row that hugs it", { width: 300 }],
    ["column", { width: 300, height: 200, flexDirection: "column" }],
  ] as [string, FlexConfig][])("keeps its radii when nothing resizes it: %s", (_, config) => {
    expect(radii(sweep(config, {}))).toEqual(new Set(["60 80"]));
    expect(radii(sweep(config, { clockwise: true }))).toEqual(new Set(["60 80"]));
  });

  it("keeps its radii when it grows in width only", () => {
    expect(radii(sweep({ width: 300, height: 200 }, { flexGrow: 1 }))).toEqual(new Set(["60 80"]));
  });

  it("has one radius at every angle when it grows, half as high as its box", () => {
    const config: FlexConfig = { width: 300, height: 200, flexDirection: "column" };
    expect(radii(sweep(config, { flexGrow: 1 }))).toEqual(new Set(["60 100"]));
    expect(radii(sweep(config, { flexGrow: 1, clockwise: true }))).toEqual(new Set(["60 100"]));
  });

  it("changes smoothly and fits when its own diameter is larger than the box", () => {
    const config: FlexConfig = { width: 400, height: 200, flexDirection: "column" };
    for (const flexGrow of [0, 1]) {
      const frames = sweep(config, { outerRadius: 160, flexGrow, flexShrink: 1 });
      frames.forEach(({ outerRadius, height }, i) => {
        expect(outerRadius).toBeLessThanOrEqual(160);
        expect(outerRadius).toBeGreaterThanOrEqual(99);
        expect(height).toBeLessThan(201);
        const before = frames[i - 1]?.outerRadius ?? outerRadius;
        expect(Math.abs(outerRadius - before)).toBeLessThan(3);
      });
    }
  });

  it("stays finite for a circle that starts out next to nothing", () => {
    for (const radius of [0, 1e-310, 1e-9]) {
      const circle = new Circle({ radius, flexGrow: 1 });
      const root = new Flex({ width: 100, height: 200, flexDirection: "column" });
      root.add(circle);
      root.computeLayout();
      expect(circle.radius()).toBe(100);
    }
  });
});

describe("an image that loads late, next to a shape", () => {
  beforeEach(() => {
    // What a server renderer sets before anything is constructed.
    vi.stubGlobal("__KONVA_MOTION_RENDERING__", true);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /** A shape beside an unsized 60x40 image, in a composition of 10 frames. */
  function film(name: string, layout: string) {
    const canvas = Konva.Util.createCanvasElement();
    canvas.width = 60;
    canvas.height = 40;
    Object.defineProperty(canvas, "naturalWidth", { value: 60 });
    Object.defineProperty(canvas, "naturalHeight", { value: 40 });
    let load = () => {};
    const loader = () =>
      new Promise<LoadedImage>((resolve) => {
        load = () => resolve(canvas as unknown as LoadedImage);
      });
    const { root, box, shape } = scene(name, layout);
    box.add(new Image({ src: "a", loader }));
    const comp = new Composition({
      id: "late-image",
      width: 400,
      height: 300,
      fps: 30,
      durationInFrames: 10,
    });
    const seq = new Sequence();
    seq.add(root);
    comp.add(seq);
    return { comp, root, shape, load: () => load() };
  }

  it.each(cases)("gives every frame the same layout: %s, %s", async (name, layout) => {
    const { comp, root, load } = film(name, layout);
    const frame = comp.renderFrame(0);
    load();
    await frame;
    const first = geometry(root);
    await comp.renderFrame(1);
    expect(geometry(root)).toEqual(first);
    comp.destroy();
  });

  it.each(["Rect", "Konva.Rect"])("keeps a width set after layout: %s", async (name) => {
    const { comp, root, shape, load } = film(name, "growing in a row");
    let set = true;
    comp.on("time", () => {
      if (set) shape.width(33);
    });
    const first = comp.renderFrame(0);
    load();
    await first;
    expect(shape.attrs.width).toBe(33);

    // From here on it is the size the shape has of its own.
    set = false;
    shape.setAttr("flexGrow", 0);
    root.computeLayout();
    expect(shape.attrs.width).toBe(33);
    comp.destroy();
  });
});
