import { expect } from "vitest";
import { Block, Flex, measure, Text } from "../../src/index.js";
import type { LayoutCase } from "../types.js";

const box = (name: string, width: number, background: string, extra: object = {}) =>
  new Block({ name, width, height: 40, background, ...extra });

export const layoutDirectionCases: LayoutCase[] = [
  {
    id: "layout-direction-row",
    group: "Layout direction",
    title: 'direction: "rtl" on a row',
    note: "The first child sits at the right and the rest follow to its left. row-reverse starts at the left.",
    build: (root) => {
      root.setAttrs({ flexDirection: "column", direction: "rtl", gap: 20 });
      const row = new Flex({ gap: 10 });
      row.add(box("a", 60, "#4ea1ff"), box("b", 100, "#ff6b4e"));
      const reversed = new Flex({ gap: 10, flexDirection: "row-reverse" });
      reversed.add(box("c", 60, "#4ea1ff"), box("d", 100, "#ff6b4e"));
      root.add(row, reversed);
    },
    expect: (p) => {
      expect([p.box(".a").x, p.box(".b").x]).toEqual([420, 310]);
      expect([p.box(".c").x, p.box(".d").x]).toEqual([0, 70]);
      p.expectColor(450, 20, "#4ea1ff");
      p.expectColor(30, 80, "#4ea1ff");
    },
  },
  {
    id: "layout-direction-column",
    group: "Layout direction",
    title: "alignItems in a right-to-left column",
    note: "flex-start is the right side and flex-end the left. Centre stays put.",
    build: (root) => {
      root.setAttrs({ flexDirection: "column", direction: "rtl", alignItems: "flex-start" });
      root.add(
        box("start", 120, "#4ea1ff"),
        box("centre", 120, "#2ea043", { alignSelf: "center" }),
        box("end", 120, "#ff6b4e", { alignSelf: "flex-end" }),
      );
    },
    expect: (p) => {
      expect([p.box(".start").x, p.box(".centre").x, p.box(".end").x]).toEqual([360, 180, 0]);
    },
  },
  {
    id: "layout-direction-edges",
    group: "Layout direction",
    title: "left and right edges keep their sides",
    note: "padding, border, margin and corner radii name physical sides, so a right-to-left hugging card keeps its accent border on the left.",
    build: (root) => {
      root.setAttrs({ alignItems: "flex-start", direction: "rtl" });
      const card = new Block({
        name: "card",
        gap: 10,
        padding: { left: 40, right: 10, top: 10, bottom: 10 },
        borderSize: { left: 12 },
        borderColor: "#f0c000",
        background: "#1f2937",
      });
      card.add(box("a", 60, "#4ea1ff", { margin: { right: 20 } }), box("b", 80, "#ff6b4e"));
      root.add(card);
    },
    expect: (p) => {
      // 12 border + 40 padding + 80 + 10 gap + 60 + 20 margin + 10 padding.
      expect(p.box(".card")).toMatchObject({ x: 248, width: 232 });
      expect([p.box(".b").x, p.box(".a").x]).toEqual([300, 390]);
      p.expectColor(254, 30, "#f0c000");
    },
  },
  {
    id: "layout-direction-inherit",
    group: "Layout direction",
    title: "nested containers and Text inherit the direction",
    note: "One direction on the root sets the rows and the reading order inside it. The bottom row opts out with its own.",
    build: (root) => {
      root.setAttrs({ flexDirection: "column", direction: "rtl", padding: 20, gap: 20 });
      const row = new Flex({ gap: 16, alignItems: "center" });
      row.add(
        box("icon", 40, "#4ea1ff"),
        new Text({ name: "t", text: "שלום world!", fontSize: 32, fill: "#ffffff" }),
      );
      const ltr = new Flex({ gap: 16, direction: "ltr" });
      ltr.add(box("first", 40, "#2ea043"), box("second", 80, "#ff6b4e"));
      root.add(row, ltr);
    },
    expect: (p) => {
      const text = p.box(".t");
      expect(p.box(".icon").x).toBe(420);
      expect(text.x + text.width).toBeCloseTo(404, 0);
      expect(measure(p.node(".t")).lines).toHaveLength(1);
      expect([p.box(".first").x, p.box(".second").x]).toEqual([20, 76]);
    },
  },
  {
    id: "layout-direction-text-box",
    group: "Layout direction",
    title: "Text with a maxWidth, and in a column with no width",
    note: "The title sits against the icon in a hugging column. The paragraph wraps at its maxWidth and lines up on the right of its box.",
    build: (root) => {
      root.setAttrs({ flexDirection: "column", direction: "rtl", gap: 20 });
      const row = new Flex({ gap: 10 });
      const column = new Flex({ flexDirection: "column" });
      column.add(new Text({ name: "title", text: "כותרת ראשית", fontSize: 30, fill: "#ffffff" }));
      row.add(box("icon", 40, "#4ea1ff"), column);
      root.add(
        row,
        new Text({ name: "body", text: "שלום עולם", fontSize: 30, maxWidth: 100, fill: "#ffffff" }),
      );
    },
    expect: (p) => {
      const title = p.box(".title");
      expect(title.x + title.width).toBeCloseTo(430, 0);
      const lines = measure(p.node(".body")).lines ?? [];
      expect(lines).toHaveLength(2);
      for (const line of lines) expect(line.x + line.width).toBeCloseTo(480, 0);
    },
  },
  {
    id: "layout-direction-runtime",
    group: "Layout direction",
    title: "direction changes between frames",
    note: "An updater flips the root from left to right to right to left, and everything inside moves on that frame.",
    frames: [1, 4],
    build: (root, seq) => {
      root.setAttrs({ gap: 10 });
      root.add(box("a", 60, "#4ea1ff"), box("b", 100, "#ff6b4e"));
      seq.register((frame) => {
        root.setAttr("direction", frame < 3 ? "ltr" : "rtl");
      });
    },
    expect: (p, frame) => {
      expect([p.box(".a").x, p.box(".b").x]).toEqual(frame < 3 ? [0, 70] : [420, 310]);
    },
  },
];
