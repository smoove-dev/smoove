import Konva from "konva";
import { describe, expect, it } from "vitest";
import { Composition } from "../engine/composition.js";
import { Sequence } from "../engine/sequence.js";
import { Block } from "./block.js";
import type { FlexConfig } from "./flex/types.js";
import { Rect } from "./shapes.js";
import { Text } from "./text/text.js";

const LONG = "one two three four five six";
const SIZE = 40;

function text(content: string, extra: object = {}): Text {
  return new Text({ text: content, fontSize: SIZE, fontFamily: "Arial", ...extra });
}

function row(config: FlexConfig, ...children: (Konva.Group | Konva.Shape)[]): Block {
  const block = new Block(config);
  for (const child of children) block.add(child);
  block.computeLayout();
  return block;
}

/** How tall the lines `t` really shows are. */
const linesHeight = (t: Text) => (t.measure().lines?.length ?? 0) * SIZE;

describe("text in a row", () => {
  it.each(["center", "bottom right"])("centres %j on both axes", (content) => {
    const comp = new Composition({
      id: `row-centre-${content}`,
      fps: 30,
      durationInFrames: 10,
      width: 300,
      height: 300,
    });
    const seq = new Sequence();
    comp.add(seq);
    const block = new Block({
      width: 300,
      height: 300,
      justifyContent: "center",
      alignItems: "center",
    });
    const label = text(content);
    block.add(label);
    seq.add(block);
    for (const frame of [1, 2]) {
      comp.setFrame(frame);
      expect(label.height()).toBe(SIZE);
      expect(label.y()).toBe(130);
    }
  });

  it("puts it on the bottom with flex-end", () => {
    const label = text("bottom right");
    row({ width: 300, height: 300, alignItems: "flex-end" }, label);
    expect(label.y()).toBe(260);
  });

  it("centres a raw Konva.Text", () => {
    const label = new Konva.Text({ text: "bottom right", fontSize: SIZE, fontFamily: "Arial" });
    row({ width: 300, height: 300, alignItems: "center" }, label);
    expect(label.y()).toBe(130);
  });

  it("centres text that wraps", () => {
    const label = text(LONG);
    row({ width: 300, height: 300, alignItems: "center" }, label);
    expect(linesHeight(label)).toBeGreaterThan(SIZE);
    expect(label.y()).toBe((300 - linesHeight(label)) / 2);
  });

  it("doesn't wrap it at the height of a row without a width", () => {
    const label = text(LONG);
    const button = row({ height: 100, alignItems: "center" }, label);
    expect(linesHeight(label)).toBe(SIZE);
    expect(label.y()).toBe(30);
    expect(button.width()).toBe(label.width());
  });

  it.each<[string, () => { label: Text; others: Rect[] }]>([
    ["fits", () => ({ label: text(LONG), others: [] })],
    [
      // Measured with 300px, then shrunk to what the squares leave.
      "shrinks",
      () => ({
        label: text(LONG, { flexShrink: 1 }),
        others: [1, 2].map(() => new Rect({ width: 70, height: 20, flexShrink: 0 })),
      }),
    ],
    ["has a flexBasis", () => ({ label: text(LONG, { flexBasis: 150 }), others: [] })],
  ])("makes a hugging row as tall as wrapped text that %s", (_, make) => {
    const { label, others } = make();
    const hugging = row({ width: 300 }, label, ...others);
    expect(linesHeight(label)).toBeGreaterThan(SIZE);
    expect(hugging.height()).toBe(linesHeight(label));

    const sized = make();
    row({ width: 300, height: 400, alignItems: "center" }, sized.label, ...sized.others);
    expect(sized.label.y()).toBe((400 - linesHeight(sized.label)) / 2);
  });

  // The column first measures the row at its own width, where the text wraps.
  it.each([
    "center",
    "flex-start",
  ] as const)("keeps a hugging row wider than its %s column one line tall", (alignItems) => {
    const pill = new Block({ padding: 30 });
    const label = text("one two three");
    pill.add(label);
    const after = new Rect({ width: 20, height: 20 });
    row({ width: 300, flexDirection: "column", alignItems }, pill, after);
    expect(pill.width()).toBeGreaterThan(300);
    expect(linesHeight(label)).toBe(SIZE);
    expect(pill.height()).toBe(SIZE + 60);
    expect(after.y()).toBe(SIZE + 60);
  });

  it("keeps an icon and a label wider than their column one line tall", () => {
    const line = new Block({ gap: 10, alignItems: "center" });
    const icon = new Rect({ width: 60, height: 20 });
    const label = text("one two three");
    line.add(icon);
    line.add(label);
    row({ width: 300, flexDirection: "column", alignItems: "center" }, line);
    expect(line.width()).toBeGreaterThan(300);
    expect(line.height()).toBe(SIZE);
    expect(icon.y()).toBe(10);
  });

  it("doesn't grow a row for text squeezed to nothing", () => {
    const label = text(LONG, { flexShrink: 1 });
    const squares = [200, 100].map((width) => new Rect({ width, height: 20, flexShrink: 0 }));
    const [left, right] = squares as [Rect, Rect];
    const squeezed = row({ width: 300 }, left, label, right);
    expect(squeezed.height()).toBe(SIZE);
  });

  it("shares a row between two cards by what their text asks for", () => {
    const labels = [text("short", { flexShrink: 1 }), text(`${LONG} seven`, { flexShrink: 1 })];
    const cards = labels.map((label) => {
      const card = new Block({ flexGrow: 1, flexShrink: 1, padding: 20, gap: 10 });
      card.add(new Rect({ width: 40, height: 40, flexShrink: 0 }));
      card.add(label);
      return card;
    });
    const shared = row({ width: 400, gap: 20 }, ...cards);
    expect(cards.map((card) => card.width())).toEqual([81, 299]);
    expect(shared.height()).toBe(Math.max(...labels.map(linesHeight)) + 40);
  });
});
