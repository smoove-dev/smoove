import { describe, expect, it } from "vitest";
import {
  Block,
  Circle,
  Composition,
  Flex,
  Group,
  measure,
  Rect,
  Sequence,
  Text,
  type TextDirection,
} from "../index.js";
import type { Align, FlexDirection, FlexProps, Justify } from "./flex/types.js";

const rect = (width: number, height = 20, extra: object = {}) =>
  new Rect({ width, height, ...extra });

/** Lay out a 50px and a 70px box, and return their x positions. */
function xs(props: FlexProps & { width?: number; height?: number }): number[] {
  const row = new Flex(props);
  const kids = [rect(50), rect(70)];
  for (const kid of kids) row.add(kid);
  row.computeLayout();
  return kids.map((kid) => kid.x());
}

describe("a right-to-left row", () => {
  it("starts at the right", () => {
    expect(xs({ width: 300, direction: "rtl", gap: 10 })).toEqual([250, 170]);
  });

  it("starts at the left when reversed", () => {
    expect(xs({ width: 300, direction: "rtl", flexDirection: "row-reverse", gap: 10 })).toEqual([
      0, 60,
    ]);
  });

  it.each<[Justify, number[]]>([
    ["flex-start", [250, 180]],
    ["center", [160, 90]],
    ["flex-end", [70, 0]],
    ["space-between", [250, 0]],
    ["space-around", [205, 45]],
    ["space-evenly", [190, 60]],
  ])("justifies %s", (justifyContent, expected) => {
    expect(xs({ width: 300, direction: "rtl", justifyContent })).toEqual(expected);
  });

  it.each<[FlexDirection, number[]]>([
    ["row", [87, 7]],
    ["row-reverse", [7, 67]],
  ])("hugs its content as a %s", (flexDirection, expected) => {
    const row = new Flex({ direction: "rtl", flexDirection, gap: 10, padding: [0, 3, 0, 7] });
    const kids = [rect(50), rect(70)];
    for (const kid of kids) row.add(kid);
    row.computeLayout();
    expect(row.width()).toBe(140);
    expect(kids.map((kid) => kid.x())).toEqual(expected);
  });

  it("grows and shrinks its children from the right", () => {
    const grow = new Flex({ width: 300, direction: "rtl" });
    const [a, b] = [rect(50), rect(70, 20, { flexGrow: 1 })];
    grow.add(a);
    grow.add(b);
    grow.computeLayout();
    expect([a.x(), a.width(), b.x(), b.width()]).toEqual([250, 50, 0, 250]);

    const shrink = new Flex({ width: 100, direction: "rtl" });
    const [c, d] = [rect(80, 20, { flexShrink: 1 }), rect(60)];
    shrink.add(c);
    shrink.add(d);
    shrink.computeLayout();
    expect([c.x(), c.width(), d.x(), d.width()]).toEqual([60, 40, 0, 60]);
  });

  it("overflows past the left edge", () => {
    expect(xs({ width: 100, direction: "rtl" })).toEqual([50, -20]);
  });
});

describe("a right-to-left column", () => {
  it.each<[Align | undefined, number[]]>([
    [undefined, [250, 230]],
    ["flex-start", [250, 230]],
    ["center", [125, 115]],
    ["flex-end", [0, 0]],
  ])("aligns %s", (alignItems, expected) => {
    const props = { direction: "rtl", flexDirection: "column", alignItems } as const;
    expect(xs({ ...props, width: 300 })).toEqual(expected);
    expect(xs({ ...props, width: 300, flexDirection: "column-reverse" })).toEqual(expected);
  });

  it.each<[Align, number]>([
    ["flex-start", 57],
    ["center", 32],
    ["flex-end", 7],
  ])("hugs its widest child and aligns %s", (alignItems, x) => {
    const column = new Block({
      direction: "rtl",
      flexDirection: "column",
      alignItems,
      padding: [0, 3, 0, 2],
      borderSize: [0, 4, 0, 5],
    });
    const short = rect(50);
    column.add(short);
    column.add(rect(100));
    column.computeLayout();
    expect(column.width()).toBe(114);
    expect(short.x()).toBe(x);
  });

  it("swaps sides for alignSelf too", () => {
    const column = new Flex({ width: 300, direction: "rtl", flexDirection: "column" });
    const start = rect(50, 20, { alignSelf: "flex-start" });
    const end = rect(50, 20, { alignSelf: "flex-end" });
    column.add(start);
    column.add(end);
    column.computeLayout();
    expect([start.x(), end.x()]).toEqual([250, 0]);
  });
});

it("keeps left and right edges on their own sides", () => {
  const row = new Block({
    width: 300,
    direction: "rtl",
    padding: { left: 5, right: 20 },
    borderSize: { left: 1, right: 4 },
  });
  const first = rect(50, 20, { margin: { left: 30, right: 6 } });
  const second = rect(70, 20, { flexGrow: 1 });
  row.add(first);
  row.add(second);
  row.computeLayout();
  expect(first.x()).toBe(300 - 24 - 6 - 50);
  expect([second.x(), second.width()]).toEqual([6, 220 - 30 - 6]);
});

describe("inheriting the direction", () => {
  function nested(outer?: TextDirection, inner?: TextDirection) {
    const page = new Flex({ width: 300, flexDirection: "column", direction: outer });
    const row = new Block({ direction: inner });
    const kids = [rect(50), rect(70)];
    for (const kid of kids) row.add(kid);
    page.add(row);
    page.computeLayout();
    return kids.map((kid) => kid.x());
  }

  it("passes from a container to the ones inside, unless they set their own", () => {
    expect(nested()).toEqual([0, 50]);
    expect(nested("rtl")).toEqual([250, 180]);
    expect(nested("rtl", "ltr")).toEqual([0, 50]);
    expect(nested("ltr", "rtl")).toEqual([250, 180]);
  });

  it("reaches a layout behind a plain Group", () => {
    const page = new Flex({ width: 300, direction: "rtl" });
    const holder = new Group();
    const row = new Flex({ width: 200 });
    const kid = rect(50);
    row.add(kid);
    holder.add(row);
    page.add(holder);
    row.computeLayout();
    expect(kid.x()).toBe(150);
  });

  it("gives Text its reading direction", () => {
    const sentence = "שלום world!";
    const line = (text: Text) => {
      const { lines } = measure(text);
      return lines?.[0]?.x ?? Number.NaN;
    };
    const inside = (direction: TextDirection | undefined, own?: TextDirection) => {
      const page = new Flex({ width: 600, flexDirection: "column", direction });
      const text = new Text({ text: sentence, fontSize: 30, direction: own });
      page.add(text);
      return line(text);
    };
    expect(inside(undefined)).toBe(0);
    expect(inside("rtl")).toBeGreaterThan(300);
    expect(inside("rtl", "ltr")).toBe(0);
    expect(inside("ltr", "rtl")).toBe(inside("rtl"));
  });
});

describe("Text whose box is not the width it wraps at", () => {
  const words = "שלום עולם";

  /** A Text's box, and the outer edges of its painted lines, in px from the root's left. */
  function painted(text: Text) {
    const x = text.x();
    const lines = text._kmMeasureLines();
    return {
      box: [x, x + text.width()] as const,
      left: x + Math.min(...lines.map((l) => l.rect.left)),
      right: x + Math.max(...lines.map((l) => l.rect.left + l.rect.width)),
      lines: lines.length,
    };
  }

  function place(direction: TextDirection, config: object, flexDirection: FlexDirection = "row") {
    const root = new Flex({ width: 600, direction, flexDirection });
    const text = new Text({ text: words, fontSize: 30, ...config });
    root.add(text);
    root.computeLayout();
    return painted(text);
  }

  it.each<[TextDirection, object]>([
    ["rtl", {}],
    ["rtl", { align: "left" }],
    ["rtl", { align: "center" }],
    ["ltr", { align: "right" }],
    ["ltr", { align: "center" }],
    ["ltr", { direction: "rtl" }],
  ])("paints a maxWidth Text inside its box (%s, %o)", (direction, config) => {
    for (const flexDirection of ["row", "column"] as const) {
      for (const [maxWidth, lines] of [
        [400, 1],
        [100, 2],
      ]) {
        const p = place(direction, { ...config, maxWidth }, flexDirection);
        expect(p.lines).toBe(lines);
        expect(p.left).toBeGreaterThanOrEqual(p.box[0] - 0.01);
        expect(p.right).toBeLessThanOrEqual(p.box[1] + 0.01);
        expect(p.box[direction === "rtl" ? 1 : 0]).toBe(direction === "rtl" ? 600 : 0);
      }
    }
  });

  it.each<TextDirection>(["ltr", "rtl"])("wraps Arabic between words only (%s)", (direction) => {
    // Without its last letters the first word is wider than the whole of it.
    const text = new Text({ text: "مرحبا بالعالم", fontSize: 44, maxWidth: 120 });
    const column = new Flex({ width: 600, direction, flexDirection: "column" });
    const next = rect(50);
    column.add(text, next);
    column.computeLayout();
    const lines = text._kmMeasureLines();
    expect(lines.map((l) => text.getText().slice(l.range.start, l.range.end).trim())).toEqual([
      "مرحبا",
      "بالعالم",
    ]);
    const bottom = Math.max(...lines.map((l) => l.rect.top + l.rect.height));
    expect(next.y()).toBeGreaterThanOrEqual(bottom);
  });

  it("keeps a maxWidth Text in its box when align is set later", () => {
    const comp = new Composition({
      id: "late-align",
      fps: 30,
      durationInFrames: 2,
      width: 600,
      height: 60,
    });
    const seq = new Sequence();
    comp.add(seq);
    const row = new Flex({ width: 600 });
    const text = new Text({ text: "hello", fontSize: 30, maxWidth: 400, fill: "#ffffff" });
    row.add(text);
    seq.add(row);
    text.setAttr("align", "right");
    comp.setFrame(1);
    const ctx = comp.captureCanvas().getContext("2d") as CanvasRenderingContext2D;
    const { data } = ctx.getImageData(0, 0, 600, 60);
    const inked: number[] = [];
    for (let i = 3; i < data.length; i += 4)
      if ((data[i] ?? 0) > 1) inked.push(((i - 3) / 4) % 600);
    expect(inked.length).toBeGreaterThan(0);
    expect(Math.max(...inked)).toBeLessThanOrEqual(text.width());
  });

  it("keeps a growing maxWidth Text at the start of its slot", () => {
    const grow = { maxWidth: 100, flexGrow: 1 };
    expect(place("rtl", grow).right).toBeCloseTo(600, 0);
    expect(place("rtl", { ...grow, direction: "ltr" }).left).toBeCloseTo(500, 0);
    expect(place("ltr", grow).left).toBeCloseTo(0, 0);
  });

  it("runs a maxWidth Text squeezed to nothing away from the start", () => {
    const squeeze = (direction: TextDirection) => {
      const row = new Flex({ width: 100, direction });
      const text = new Text({ text: words, fontSize: 30, maxWidth: 400, flexShrink: 1 });
      row.add(rect(100), text);
      row.computeLayout();
      return painted(text);
    };
    const [ltr, rtl] = [squeeze("ltr"), squeeze("rtl")];
    expect(ltr.box).toEqual([100, 100]);
    expect(ltr.left).toBeCloseTo(100, 0);
    expect(rtl.box).toEqual([0, 0]);
    expect(rtl.right).toBeCloseTo(0, 0);
  });

  it("moves the highlight with the text", () => {
    const root = new Flex({ width: 600, direction: "rtl" });
    const text = new Text({
      text: words,
      fontSize: 30,
      maxWidth: 100,
      flexGrow: 1,
      highlights: [{ start: 0, end: 4, background: "#ff0" }],
    });
    root.add(text);
    root.computeLayout();
    const mark = text.find<Rect>("Rect")[0];
    const box = mark?.getClientRect({ relativeTo: root });
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeCloseTo(600, 0);
  });

  it("stays in line with its siblings in a column with no width", () => {
    const beside = (direction: TextDirection) => {
      const row = new Flex({ width: 600, direction, gap: 10 });
      const column = new Flex({ flexDirection: "column" });
      const title = new Text({ text: "כותרת ראשית", fontSize: 30 });
      column.add(title);
      row.add(rect(40), column);
      row.computeLayout();
      row.computeLayout();
      return [column.x() + title.x(), column.x() + title.x() + title.width()] as const;
    };
    const [left, right] = beside("ltr");
    expect(left).toBe(50);
    expect(beside("rtl")).toEqual([600 - right, 600 - left]);

    const card = new Block({ direction: "rtl", flexDirection: "column", padding: 20 });
    const title = new Text({ text: "כותרת", fontSize: 30 });
    card.add(title, rect(300));
    card.computeLayout();
    expect(card.width()).toBe(340);
    expect(title.x() + title.width()).toBeCloseTo(320, 5);
  });
});

it("puts a shape that can't fill its slot at the start of it", () => {
  const x = (direction: TextDirection) => {
    const row = new Flex({ width: 300, height: 40, direction });
    const dot = new Circle({ radius: 20, flexGrow: 1 });
    row.add(dot);
    row.computeLayout();
    return dot.x();
  };
  expect([x("ltr"), x("rtl")]).toEqual([20, 280]);
});

it("ignores a direction it doesn't know, for boxes and Text alike", () => {
  const outer = new Flex({ width: 300, direction: "rtl" });
  const inner = new Flex({ width: 200, direction: "auto" as TextDirection });
  const kid = rect(50);
  inner.add(kid);
  outer.add(inner);
  outer.computeLayout();
  expect(kid.x()).toBe(150);
});

describe("changing the direction while playing", () => {
  it("moves the children and the text inside on the same frame", () => {
    const comp = new Composition({
      id: "direction-runtime",
      fps: 30,
      durationInFrames: 10,
      width: 600,
      height: 100,
    });
    const seq = new Sequence();
    comp.add(seq);
    const row = new Flex({ width: 600 });
    const box = rect(50);
    const loose = new Text({ text: "שלום!", width: 300, fontSize: 30 });
    const holder = new Group({ width: 300, height: 40 });
    holder.add(loose);
    const label = new Text({ text: "שלום!", width: 200, fontSize: 30 });
    row.add(box, label, holder);
    seq.add(row);
    seq.register((frame) => {
      row.setAttr("direction", frame >= 5 ? "rtl" : undefined);
    });
    const at = (frame: number) => {
      comp.setFrame(frame);
      return [
        box.attrs.x,
        label.attrs.x,
        label._kmMeasureLines()[0]?.rect.left,
        loose._kmMeasureLines()[0]?.rect.left,
      ];
    };

    const ltr = at(1);
    expect(ltr).toEqual([0, 50, 0, 0]);
    const rtl = at(6);
    expect(rtl.slice(0, 2)).toEqual([550, 350]);
    expect(rtl[2]).toBeGreaterThan(50);
    expect(rtl[3]).toBeGreaterThan(150);
    expect(at(1)).toEqual(ltr);
  });

  it("shows in the next size or position read", () => {
    const row = new Flex({ width: 300, flexDirection: "row" });
    const kid = rect(50);
    row.add(kid);
    expect(kid.measure().x).toBe(0);
    row.setAttr("direction", "rtl");
    expect(kid.measure().x).toBe(250);
  });
});
