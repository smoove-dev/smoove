import Konva from "konva";
import { describe, expect, it, vi } from "vitest";
import { Composition } from "../engine/composition.js";
import { Sequence } from "../engine/sequence.js";
import { Block, type BlockConfig } from "./block.js";
import { Image } from "./image.js";
import { Rect } from "./shapes.js";
import { Text } from "./text/text.js";

// A percentage inside a container that hugs its content. CSS sizes the container
// with the child treated as `auto`, then resolves the percentage against that.
// Every number here was measured in Chrome with `flex-shrink: 0`.

type Box = [x: number, y: number, width: number, height: number];

const rect = (width: number, height: number) => new Rect({ width, height });

function block(config: BlockConfig, ...children: Konva.Node[]): Block {
  const b = new Block(config);
  for (const child of children) b.add(child as Konva.Shape);
  return b;
}

function bitmap(width: number, height: number): HTMLImageElement {
  const src = Konva.Util.createCanvasElement() as unknown as HTMLImageElement;
  Object.defineProperties(src, {
    naturalWidth: { value: width },
    naturalHeight: { value: height },
    complete: { value: true },
  });
  return src;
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

describe("right to left, in an item that grows", () => {
  it("runs from the right wherever the percentage sits", () => {
    const [first, icon, second] = [
      rect(0, 10).width("50%"),
      rect(30, 30),
      rect(0, 10).width("20%"),
    ];
    const item = block({ flexGrow: 1, padding: [0, 10, 0, 40] }, first, icon, second);
    const side = rect(80, 80);
    const row = block({ direction: "rtl", width: 600, gap: 20 }, side, item);
    row.computeLayout();
    expect([side.x(), item.x(), item.width()]).toEqual([520, 0, 500]);
    expect([first, icon, second].map((n) => [n.x(), n.width()])).toEqual([
      [265, 225],
      [235, 30],
      [145, 90],
    ]);
  });
});

describe('in a Block with overflow: "hidden"', () => {
  function draw(config: BlockConfig, ...children: Konva.Node[]) {
    const comp = new Composition({
      id: "percent-overflow",
      width: 200,
      height: 100,
      fps: 30,
      durationInFrames: 1,
    });
    const seq = new Sequence();
    comp.add(seq);
    const row = block({ x: 50, overflow: "hidden", ...config }, ...children);
    seq.add(row);
    comp.setFrame(0);
    const ctx = comp.captureCanvas().getContext("2d") as CanvasRenderingContext2D;
    const painted = (x: number) => ctx.getImageData(x, 20, 1, 1).data[3] === 255;
    return { row, painted };
  }

  it.each(["ltr", "rtl"] as const)("clips at the width it hugs to (%s)", (direction) => {
    const wide = new Block({ width: "150%", height: 40, background: "#ff0000" });
    wide.add(rect(80, 10));
    const { row, painted } = draw({ direction }, wide, rect(20, 40));
    expect(row.width()).toBe(100);
    expect(box(wide)).toEqual([direction === "rtl" ? -50 : 0, 0, 150, 40]);
    // The box spans 50 to 150 on the canvas.
    expect([45, 55, 145, 155].map(painted)).toEqual([false, true, true, false]);
  });

  it("sizes a percentage inside the border and padding", () => {
    const half = rect(0, 10).width("50%");
    const row = block({ overflow: "hidden", borderSize: 3, padding: 7 }, half);
    row.add(rect(60, 60));
    expect([row.width(), half.x(), half.width()]).toEqual([80, 10, 30]);
  });
});

it("resolves against a root 0 wide instead of hugging", () => {
  const half = block({ width: "50%", height: 40 }, rect(100, 10));
  const grown = block({ flexGrow: 1 }, rect(0, 10).width("50%"), rect(5, 5));
  const root = block({ width: 0 }, half, grown);
  root.computeLayout();
  expect([root.width(), half.width()]).toEqual([0, 0]);
  expect(box(grown).every(Number.isFinite)).toBe(true);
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
    const image = new Image({ src: bitmap(80, 40), width: "50%" });
    const row = block({ alignItems: "flex-start" }, image, rect(60, 60));
    expect(row.width()).toBe(140);
    expect(size(image)).toEqual([70, 35]);
  });

  it("keeps the image's ratio when its other side is in pixels", () => {
    const tall = new Image({ src: bitmap(4000, 3000), width: 200, height: "100%" });
    const card = block({ width: 500 }, tall, rect(150, 140));
    expect(card.height()).toBe(150);
    expect(size(tall)).toEqual([200, 150]);

    const wide = new Image({ src: bitmap(4000, 3000), width: "100%", height: 120 });
    const column = block({ flexDirection: "column" }, wide, rect(300, 20));
    expect(column.width()).toBe(300);
    expect(size(wide)).toEqual([300, 120]);
  });

  it.each([
    "row",
    "column",
  ] as const)("keeps the image's ratio when its other side is a percentage, in a %s", (flexDirection) => {
    const photo = new Image({ src: bitmap(4000, 3000), width: "40%", height: "100%" });
    const card = block({ width: 520, padding: 10, flexDirection }, photo);
    expect(card.height()).toBe(170);
    expect(size(photo)).toEqual([200, 150]);
  });

  it("keeps text on one line at any fractional padding", () => {
    // Rounding the row's width breaks at a few fractions, in a pattern that
    // repeats every 1.5px: the outer padding is a third of the inner one.
    for (let step = 0; step < 15; step++) {
      const padding = 10 + step / 10;
      const text = label();
      const column = block({ flexDirection: "column", padding }, label().width("auto"));
      const row = block({ padding }, text, rect(0, 12).width("20%"));
      const outer = block({ padding: padding / 3 }, row, rect(10, 10).width("5%"), column);
      outer.computeLayout();
      expect(text.measure().lines.length, `padding ${padding}`).toBe(1);
    }
  });
});

// Not CSS, which would start the item at the width of the unwrapped text.
describe("an item that grows in a sized row", () => {
  const paragraph = "The quick brown fox jumps over the lazy dog and keeps on running. ".repeat(3);
  const text = () => new Text({ text: paragraph.trim(), fontSize: 20, lineHeight: 1 });

  it("wraps percentage-sized text in the space it grows into", () => {
    const words = text().width("100%");
    const item = block({ flexDirection: "column", flexGrow: 1 }, words);
    const row = block({ width: 600, gap: 20 }, rect(80, 80), item);
    row.computeLayout();
    expect([item.x(), item.width(), words.width()]).toEqual([100, 500, 500]);
    expect(words.measure().lines.length).toBeGreaterThan(1);
  });

  it("wraps percentage-sized text in a row that grows", () => {
    const words = text().width("100%");
    const item = block({ flexGrow: 1 }, words);
    const row = block({ width: 600, gap: 20 }, rect(80, 80), item);
    row.computeLayout();
    expect([item.x(), item.width(), words.width()]).toEqual([100, 500, 500]);
    expect(words.measure().lines.length).toBeGreaterThan(1);
  });

  it("does so wherever the percentage sits in the row", () => {
    const [first, second] = [text().width("50%"), text().width("50%")];
    const icon = rect(30, 30);
    const item = block({ flexGrow: 1, padding: [0, 10, 0, 40] }, first, icon, second);
    const row = block({ width: 600, gap: 20 }, rect(80, 80), item);
    row.computeLayout();
    expect(item.width()).toBe(500);
    expect([first, icon, second].map((n) => [n.x(), n.width()])).toEqual([
      [40, 225],
      [265, 30],
      [295, 225],
    ]);
  });

  it("wraps in a row inside a column that grows", () => {
    const words = text().width("80%");
    const icon = rect(30, 30);
    const line = block({ alignSelf: "stretch" }, words, icon);
    const item = block({ flexDirection: "column", flexGrow: 1 }, line);
    const row = block({ width: 600 }, rect(100, 80), item);
    row.computeLayout();
    expect([item.width(), line.width(), words.width(), icon.x()]).toEqual([500, 500, 400, 400]);
  });

  it("shares the space between growing rows in fractions", () => {
    const items = [0, 1, 2].map(() => block({ flexGrow: 1 }, rect(0, 10).width("100%")));
    const row = block({ width: 500 }, ...items);
    row.computeLayout();
    expect(items.map((n) => n.x())).toEqual([0, 167, 333]);
  });

  it("keeps a full-height child inside a column that grows", () => {
    const tall = block({ width: 50, height: "100%" }, rect(50, 900));
    const caption = rect(50, 20);
    const body = block({ flexDirection: "column", flexGrow: 1 }, tall, caption);
    const page = block({ flexDirection: "column", width: 300, height: 400 }, rect(300, 80), body);
    page.computeLayout();
    expect([body.y(), body.height(), tall.height(), caption.y()]).toEqual([80, 320, 320, 320]);
  });

  it("wraps in an item that grows inside another one", () => {
    const words = text().width("100%");
    const inner = block({ flexDirection: "column", flexGrow: 1 }, words);
    const outer = block({ flexGrow: 1 }, rect(50, 50), inner);
    const row = block({ width: 600 }, rect(100, 80), outer);
    row.computeLayout();
    expect([outer.width(), inner.width(), words.width()]).toEqual([500, 450, 450]);
  });

  it("wraps text next to a full-width divider", () => {
    const words = text();
    const divider = rect(0, 2).width("100%");
    const item = block({ flexDirection: "column", flexGrow: 1 }, words, divider);
    const row = block({ width: 600, gap: 20 }, rect(80, 80), item);
    row.computeLayout();
    expect([item.width(), words.width(), divider.width()]).toEqual([500, 500, 500]);
    expect(words.measure().lines.length).toBeGreaterThan(1);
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
