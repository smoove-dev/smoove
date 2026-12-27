import Konva from "konva";
import { describe, expect, it, vi } from "vitest";
import { Block } from "./block.js";
import type { FlexConfig } from "./flex/types.js";
import { Image } from "./image.js";
import { Rect } from "./shapes.js";
import { Text } from "./text/text.js";

// A percentage inside a container that hugs its content. CSS sizes the container
// with the child treated as `auto`, then resolves the percentage against that.
// Every number here was measured in Chrome with `flex-shrink: 0`.

type Box = [x: number, y: number, width: number, height: number];

const rect = (width: number, height: number) => new Rect({ width, height });

function block(config: FlexConfig, ...children: Konva.Node[]): Block {
  const b = new Block(config);
  for (const child of children) b.add(child as Konva.Shape);
  return b;
}

const box = (n: Konva.Node): Box => [n.x(), n.y(), n.width(), n.height()];
const size = (n: Konva.Node) => [n.width(), n.height()];

describe("a percentage width in a container that hugs its width", () => {
  it("resolves against the width the row hugs to", () => {
    const half = block({ width: "50%", height: 40 });
    const last = rect(60, 60);
    const row = block({ flexDirection: "row", height: 100 }, half, last);
    expect(size(row)).toEqual([60, 100]);
    expect(box(half)).toEqual([0, 0, 30, 40]);
    expect(box(last)).toEqual([30, 0, 60, 60]);
  });

  it("counts the child's own content while hugging", () => {
    const half = block({ width: "50%", height: 40 }, rect(100, 10));
    const last = rect(60, 60);
    const row = block({ gap: 10, padding: [5, 6, 7, 8] }, half, last);
    expect(size(row)).toEqual([184, 72]);
    expect(box(half)).toEqual([8, 5, 85, 40]);
    expect(box(last)).toEqual([103, 5, 60, 60]);
  });

  it("works in a reversed row", () => {
    const half = block({ width: "50%", height: 40 }, rect(100, 10));
    const last = rect(60, 60);
    const row = block({ flexDirection: "row-reverse" }, half, last);
    expect(row.width()).toBe(160);
    expect(box(half)).toEqual([80, 0, 80, 40]);
    expect(box(last)).toEqual([20, 0, 60, 60]);
  });

  it("resolves across a column", () => {
    const half = block({ width: "50%", height: 40 }, rect(100, 10));
    const column = block({ flexDirection: "column" }, half, rect(60, 60));
    expect(size(column)).toEqual([100, 100]);
    expect(half.width()).toBe(50);
  });

  it("resolves through nested hugging containers, outermost first", () => {
    const inner = block({ width: "50%", height: 10 }, rect(80, 5));
    const outer = block({ width: "50%" }, inner, rect(40, 10));
    const row = block({}, outer, rect(60, 60));
    expect(row.width()).toBe(180);
    expect(outer.width()).toBe(90);
    expect(inner.width()).toBe(45);
  });

  it("resolves in an item that grows or hugs inside a sized row", () => {
    for (const [flexGrow, width] of [
      [1, 240],
      [0, 40],
    ] as const) {
      const half = rect(0, 10).width("50%");
      const item = block({ flexGrow }, half, rect(40, 30));
      const last = rect(60, 60);
      const row = block({ width: 300 }, item, last);
      row.computeLayout();
      expect(item.width()).toBe(width);
      expect(half.width()).toBe(width / 2);
      expect(last.x()).toBe(width);
    }
  });

  it("keeps up when the content changes size", () => {
    const half = block({ width: "50%", height: 40 });
    const last = rect(60, 60);
    const row = block({}, half, last);
    expect(half.width()).toBe(30);
    last.width(100);
    expect([row.width(), half.width()]).toEqual([100, 50]);
  });
});

describe("a percentage height in a container that hugs its height", () => {
  it.each(["column", "column-reverse"] as const)("counts as auto in a %s", (flexDirection) => {
    const half = block({ width: 40, height: "50%" }, rect(10, 100));
    const last = rect(60, 60);
    const column = block({ flexDirection, width: 100 }, half, last);
    expect(column.height()).toBe(160);
    expect(half.height()).toBe(100);
    expect([half.y(), last.y()]).toEqual(flexDirection === "column" ? [0, 100] : [60, 0]);
  });

  it("counts as auto across a row, without stretching", () => {
    const half = block({ width: 40, height: "50%" }, rect(10, 20));
    const row = block({}, half, rect(60, 60));
    expect(row.height()).toBe(60);
    expect(half.height()).toBe(20);
  });

  it("resolves once a row stretches the container", () => {
    const half = rect(20, 0).height("50%");
    const last = rect(40, 100);
    const item = block({ flexDirection: "column" }, half, last);
    const row = block({}, item, rect(60, 30));
    row.computeLayout();
    expect(item.height()).toBe(100);
    expect(half.height()).toBe(50);
    expect(last.y()).toBe(50);
  });

  it("resolves in an item of a column that has a height", () => {
    const half = rect(20, 0).height("50%");
    const item = block({}, half, rect(40, 30));
    const column = block({ flexDirection: "column", width: 100, height: 200 }, item);
    column.computeLayout();
    expect(item.height()).toBe(30);
    expect(half.height()).toBe(15);
  });
});

describe("right to left", () => {
  it("places a percentage child from the right of a hugging row", () => {
    const half = block({ width: "50%", height: 40 }, rect(100, 10));
    const last = rect(60, 60);
    const row = block({ direction: "rtl", gap: 10, padding: [5, 6, 7, 8] }, half, last);
    expect(size(row)).toEqual([184, 72]);
    expect(box(half)).toEqual([93, 5, 85, 40]);
    expect(box(last)).toEqual([23, 5, 60, 60]);
  });

  it("runs a reversed row from the left", () => {
    const half = block({ width: "50%", height: 40 }, rect(100, 10));
    const last = rect(60, 60);
    const row = block({ direction: "rtl", flexDirection: "row-reverse" }, half, last);
    expect(row.width()).toBe(160);
    expect(box(half)).toEqual([0, 0, 80, 40]);
    expect(box(last)).toEqual([80, 0, 60, 60]);
  });

  it("keeps a percentage child on the right of a hugging column", () => {
    const half = block({ width: "50%", height: 40 }, rect(100, 10));
    const last = rect(60, 60);
    const column = block({ direction: "rtl", flexDirection: "column" }, half, last);
    expect(size(column)).toEqual([100, 100]);
    expect(box(half)).toEqual([50, 0, 50, 40]);
    expect(box(last)).toEqual([40, 40, 60, 60]);
  });

  it("inherits the direction through nested percentages", () => {
    const inner = block({ width: "50%", height: 10 }, rect(80, 5));
    const outer = block({ width: "50%" }, inner, rect(40, 10));
    const row = block({ direction: "rtl" }, outer, rect(60, 60));
    row.computeLayout();
    expect([row.width(), outer.x(), outer.width()]).toEqual([180, 90, 90]);
    expect([inner.x(), inner.width()]).toEqual([45, 45]);
  });
});

describe("leaves with a percentage size in a hugging container", () => {
  const label = () => new Text({ text: "Hello wide world", fontSize: 20, lineHeight: 1 });
  const natural = (() => {
    const row = block({}, label());
    return row.width();
  })();

  it("sizes the row to the text on one line, then wraps the text into its share", () => {
    const text = label().width("50%");
    const row = block({}, text, rect(60, 60));
    row.computeLayout();
    expect(row.width()).toBe(natural + 60);
    expect(text.width()).toBeCloseTo((natural + 60) / 2, 0);
    expect(text.measure().lines.length).toBeGreaterThan(1);
  });

  it("counts text inside a percentage-sized column", () => {
    const column = block({ width: "50%", flexDirection: "column" }, label());
    const row = block({}, column, rect(60, 60));
    expect(row.width()).toBe(natural + 60);
    expect(column.width()).toBeCloseTo((natural + 60) / 2, 0);
  });

  it("sizes the row to the image's natural width", () => {
    const src = Konva.Util.createCanvasElement() as unknown as HTMLImageElement;
    Object.defineProperties(src, {
      naturalWidth: { value: 80 },
      naturalHeight: { value: 40 },
      complete: { value: true },
    });
    const image = new Image({ src, width: "50%" });
    const row = block({ alignItems: "flex-start" }, image, rect(60, 60));
    expect(row.width()).toBe(140);
    expect(image.width()).toBe(70);
    expect(image.height()).toBeGreaterThan(0);
  });
});

it("never hands Konva a NaN", () => {
  const warn = vi.spyOn(Konva.Util, "warn");
  for (const flexDirection of ["row", "column", "row-reverse", "column-reverse"] as const) {
    const half = block({ width: "50%", height: "50%" }, rect(10, 10));
    const row = block({ flexDirection, justifyContent: "center", alignItems: "center" }, half);
    const last = rect(60, 60);
    row.add(last);
    row.computeLayout();
    for (const n of [row, half, last]) expect(box(n).every(Number.isFinite)).toBe(true);
  }
  expect(warn).not.toHaveBeenCalled();
  warn.mockRestore();
});
