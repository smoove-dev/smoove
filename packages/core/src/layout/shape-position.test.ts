import Konva from "konva";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Composition } from "../engine/composition.js";
import type { LoadedImage } from "../engine/runtime-defaults.js";
import { Sequence } from "../engine/sequence.js";
import { Block } from "./block.js";
import { Flex } from "./flex/flex.js";
import { layoutVersion } from "./flex/record.js";
import type { FlexConfig } from "./flex/types.js";
import { Image } from "./image.js";
import { Arc, Circle, Rect, RegularPolygon, Ring, Star, Wedge } from "./shapes.js";
import { Text } from "./text/text.js";

/**
 * A shape with one radius is as wide as its height makes it. When a column
 * resizes one, the space across the column has to follow, on the first layout.
 */

type Props = Record<string, unknown>;
type Span = [from: number, to: number];

const ALIGN = ["flex-start", "center", "flex-end", "stretch"] as const;

type Expected = {
  make: (radius: number, props: Props) => Konva.Shape;
  /** Left and right edge per `alignItems`, in a column 300 wide. */
  grown: Span[];
  shrunk: Span[];
  /** Size of the shape with its own radius: 20 where it grows, 60 where it shrinks. */
  small: [width: number, height: number];
  large: [width: number, height: number];
};

/** Bounds as wide and high as the diameter: 200 in the high column, 60 in the low one. */
const FULL: Omit<Expected, "make"> = {
  grown: [
    [0, 200],
    [50, 250],
    [100, 300],
    [0, 200],
  ],
  shrunk: [
    [0, 60],
    [120, 180],
    [240, 300],
    [0, 60],
  ],
  small: [40, 40],
  large: [120, 120],
};

const SHAPES: Record<string, Expected> = {
  Circle: { ...FULL, make: (radius, p) => new Circle({ radius, ...p }) },
  Ring: {
    ...FULL,
    make: (r, p) => new Ring({ innerRadius: r / 2, outerRadius: r, ...p }),
  },
  Star: {
    ...FULL,
    make: (r, p) => new Star({ numPoints: 5, innerRadius: r / 2, outerRadius: r, ...p }),
  },
  Wedge: { ...FULL, make: (radius, p) => new Wedge({ radius, angle: 60, ...p }) },
  "Whole arc": {
    ...FULL,
    make: (r, p) => new Arc({ innerRadius: r / 2, outerRadius: r, angle: 360, ...p }),
  },
  // As wide as one radius. Growing gives it a radius of 100, shrinking one of 60.
  "Quarter arc": {
    make: (r, p) => new Arc({ innerRadius: r / 2, outerRadius: r, angle: 90, ...p }),
    grown: [
      [0, 100],
      [100, 200],
      [200, 300],
      [0, 100],
    ],
    shrunk: [
      [0, 60],
      [120, 180],
      [240, 300],
      [0, 60],
    ],
    small: [20, 20],
    large: [60, 60],
  },
  // 1.73 radii wide and 1.5 high: radius 100 when it grows, 40 when it shrinks.
  Triangle: {
    make: (radius, p) => new RegularPolygon({ sides: 3, radius, ...p }),
    grown: [
      [0, 173.2],
      [63.4, 236.6],
      [126.8, 300],
      [0, 173.2],
    ],
    shrunk: [
      [0, 69.3],
      [115.4, 184.6],
      [230.7, 300],
      [0, 69.3],
    ],
    small: [34.6, 30],
    large: [103.9, 90],
  },
};

/** `shape` in a container, and a neighbour right of that container. */
function scene(config: FlexConfig, shape: Konva.Shape) {
  const box = new Flex(config);
  box.add(shape);
  const next = new Rect({ width: 10, height: 10 });
  const root = new Flex({ flexDirection: "row", alignItems: "flex-start" });
  root.add(box, next);
  return { root, box, next };
}

function bounds(shape: Konva.Node, box: Konva.Container) {
  const { x, y, width, height } = shape.getClientRect({ relativeTo: box, skipStroke: true });
  return { x: [x, x + width] as Span, y: [y, y + height] as Span };
}

/** Layout puts boxes on whole pixels. */
function near(actual: number[], expected: number[]): void {
  expect(actual).toHaveLength(expected.length);
  actual.forEach((value, i) => {
    expect(Math.abs(value - (expected[i] as number)), `${actual} is not ${expected}`).toBeLessThan(
      1.01,
    );
  });
}

const cases = Object.keys(SHAPES).flatMap((name) =>
  ALIGN.flatMap((align, i) => [
    { name, align, i, grows: true },
    { name, align, i, grows: false },
  ]),
);
const flexible = (grows: boolean): Props => (grows ? { flexGrow: 1 } : { flexShrink: 1 });

describe("where a resized round shape lands", () => {
  it.each(cases)("in a column with a width: $name, $align, grows $grows", (c) => {
    const { make, grown, shrunk } = SHAPES[c.name] as Expected;
    const shape = make(c.grows ? 20 : 60, flexible(c.grows));
    const height = c.grows ? 200 : 60;
    const { root, box, next } = scene(
      { flexDirection: "column", width: 300, height, alignItems: c.align },
      shape,
    );
    for (let pass = 0; pass < 3; pass++) {
      root.computeLayout();
      near(bounds(shape, box).x, (c.grows ? grown : shrunk)[c.i] as Span);
      expect(bounds(shape, box).y[0]).toBeCloseTo(0);
      expect(next.x()).toBe(300);
    }
  });

  it.each(cases)("in a column that hugs it: $name, $align, grows $grows", (c) => {
    const { make, grown, shrunk } = SHAPES[c.name] as Expected;
    const shape = make(c.grows ? 20 : 60, flexible(c.grows));
    const height = c.grows ? 200 : 60;
    const { root, box, next } = scene(
      { flexDirection: "column", height, alignItems: c.align },
      shape,
    );
    const drawn = (c.grows ? grown : shrunk)[0] as Span;
    for (let pass = 0; pass < 3; pass++) {
      root.computeLayout();
      near(bounds(shape, box).x, drawn);
      near([next.x()], [drawn[1]]);
    }
  });

  // A row leaves the height alone, and with it the radius.
  it.each(cases)("in a row: $name, $align, grows $grows", (c) => {
    const { make, small, large } = SHAPES[c.name] as Expected;
    const [w, h] = c.grows ? small : large;
    const width = c.grows ? 200 : 60;
    for (const height of [300, undefined]) {
      const shape = make(c.grows ? 20 : 60, flexible(c.grows));
      const { root, box, next } = scene({ width, height, alignItems: c.align }, shape);
      const free = (height ?? h) - h;
      const top = [0, free / 2, free, 0][c.i] as number;
      for (let pass = 0; pass < 3; pass++) {
        root.computeLayout();
        near(bounds(shape, box).x, [0, w]);
        near(bounds(shape, box).y, [top, top + h]);
        expect(next.x()).toBe(width);
      }
    }
  });

  it("right to left, at the right edge", () => {
    const circle = new Circle({ radius: 20, flexGrow: 1 });
    const { root, box } = scene(
      { flexDirection: "column", width: 300, height: 200, direction: "rtl" },
      circle,
    );
    root.computeLayout();
    expect(bounds(circle, box).x).toEqual([100, 300]);
  });

  it("nested, with every container around it as wide as it needs", () => {
    const circle = new Circle({ radius: 20, flexGrow: 1 });
    const column = new Flex({ flexDirection: "column", flexGrow: 1 });
    column.add(circle, new Rect({ width: 30, height: 20 }));
    const card = new Block({ flexDirection: "column", height: 200, padding: 10 });
    card.add(column);
    const next = new Rect({ width: 10, height: 10 });
    const root = new Flex({ flexDirection: "row" });
    root.add(card, next);
    root.computeLayout();
    expect(circle.radius()).toBe(80);
    expect([column.width(), card.width(), next.x()]).toEqual([160, 180, 180]);
  });

  it("in the lines of a column that wraps", () => {
    const circle = new Circle({ radius: 20, flexGrow: 1 });
    const second = new Rect({ width: 30, height: 60 });
    const { root, box, next } = scene(
      { flexDirection: "column", flexWrap: "wrap", height: 80, alignItems: "center" },
      circle,
    );
    box.add(second);
    for (let pass = 0; pass < 3; pass++) {
      root.computeLayout();
      // The circle has the first line to itself, and fills it.
      expect(bounds(circle, box).x).toEqual([0, 80]);
      expect([second.x(), next.x()]).toEqual([80, 110]);
    }
  });

  it("never covers its neighbour when its new width moves its height again", () => {
    // In a column as wide as the circle was, the text takes two lines. In the
    // wider one it takes a single line, which leaves the circle more height.
    const text = new Text({ text: "one two", fontSize: 16, lineHeight: 1 });
    const circle = new Circle({ radius: 20, flexGrow: 1 });
    const column = new Flex({ flexDirection: "column", height: 200, flexGrow: 1 });
    column.add(text, circle);
    const next = new Rect({ width: 10, height: 10 });
    const root = new Flex({ flexDirection: "row" });
    root.add(column, next);
    for (let pass = 0; pass < 3; pass++) {
      root.computeLayout();
      expect(text.height()).toBe(16);
      expect([circle.radius(), circle.x(), column.width(), next.x()]).toEqual([84, 84, 168, 168]);
    }
  });

  it.each([
    ["flex-start", "ltr", 20],
    ["center", "ltr", 75],
    ["flex-end", "ltr", 130],
    ["flex-start", "rtl", 130],
    ["center", "rtl", 75],
    ["flex-end", "rtl", 20],
  ] as const)("stays aligned when its new width wraps its neighbour: %s, %s", (align, direction, x) => {
    const circle = new Circle({ radius: 20, flexGrow: 1 });
    const column = new Flex({ flexDirection: "column", alignItems: align });
    column.add(circle);
    const root = new Flex({ width: 200, flexWrap: "wrap", alignItems: "stretch", direction });
    root.add(column, new Rect({ width: 100, height: 150 }));
    for (let pass = 0; pass < 3; pass++) {
      root.computeLayout();
      expect([column.width(), circle.radius(), circle.x()]).toEqual([150, 20, x]);
    }
  });

  // Props can come from JSON.
  it.each(["abc", {}, Number.NaN, -20])("fills its box when its radius is %o", (radius) => {
    const p = { flexGrow: 1 } as Props;
    const shapes = [
      new Circle({ radius, ...p } as never),
      new Wedge({ radius, angle: 60, ...p } as never),
      new RegularPolygon({ sides: 4, radius, ...p } as never),
      new Star({ numPoints: 5, innerRadius: 5, outerRadius: radius, ...p } as never),
      new Ring({ innerRadius: 5, outerRadius: radius, ...p } as never),
      new Arc({ innerRadius: 5, outerRadius: radius, angle: 360, ...p } as never),
    ];
    for (const shape of shapes) {
      const { root, next } = scene({ flexDirection: "column", height: 200 }, shape);
      for (let pass = 0; pass < 2; pass++) {
        root.computeLayout();
        expect(shape.attrs.radius ?? shape.attrs.outerRadius, shape.className).toBe(100);
        expect(next.x(), shape.className).toBe(200);
      }
    }
  });

  it.each([{ innerRadius: "abc" }, { angle: "abc" }])("keeps its layout finite with %o", (bad) => {
    for (const flexDirection of ["row", "column"] as const) {
      const arc = new Arc({
        innerRadius: 5,
        outerRadius: 20,
        angle: 90,
        flexGrow: 1,
        ...bad,
      } as never);
      const { root, box, next } = scene({ flexDirection, height: 200 }, arc);
      root.computeLayout();
      const numbers = [arc.outerRadius(), box.width(), box.height(), next.x()];
      expect(numbers.every(Number.isFinite), `${numbers}`).toBe(true);
    }
  });

  it("follows a change that leaves its own bounds as they were", () => {
    // Both are 40 by 40, but the second grows to twice the width.
    const arc = new Arc({ innerRadius: 0, outerRadius: 40, angle: 90, flexGrow: 1 });
    const { root, next } = scene({ flexDirection: "column", height: 200 }, arc);
    root.computeLayout();
    expect(next.x()).toBe(100);
    arc.setAttrs({ outerRadius: 20, angle: 360 });
    root.computeLayout();
    expect(next.x()).toBe(200);
  });

  it("still skips a layout when nothing changed", () => {
    const { root } = scene(
      { flexDirection: "column", height: 200 },
      new Circle({ radius: 20, flexGrow: 1 }),
    );
    root.computeLayout();
    const ran = layoutVersion(root);
    root.computeLayout();
    expect(layoutVersion(root)).toBe(ran);
  });
});

describe("with an image that loads late", () => {
  beforeEach(() => {
    // What a server renderer sets before anything is constructed.
    vi.stubGlobal("__KONVA_MOTION_RENDERING__", true);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("the first frame has the shape and its neighbour in place", async () => {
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
    const circle = new Circle({ radius: 20, flexGrow: 1 });
    const { root, box, next } = scene({ flexDirection: "column", height: 200 }, circle);
    box.add(new Image({ src: "a", loader }));
    const comp = new Composition({
      id: "late",
      width: 400,
      height: 300,
      fps: 30,
      durationInFrames: 9,
    });
    const seq = new Sequence();
    seq.add(root);
    comp.add(seq);

    const frame = comp.renderFrame(0);
    load();
    await frame;
    expect([circle.attrs.radius, circle.attrs.x, next.attrs.x]).toEqual([80, 80, 160]);
    await comp.renderFrame(1);
    expect([circle.attrs.radius, circle.attrs.x, next.attrs.x]).toEqual([80, 80, 160]);
    comp.destroy();
  });
});
