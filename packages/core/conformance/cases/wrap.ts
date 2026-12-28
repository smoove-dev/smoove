import { expect } from "vitest";
import { Block, Text } from "../../src/index.js";
import type { LayoutCase } from "../types.js";

export const wrapCases: LayoutCase[] = [
  {
    id: "wrap-row",
    group: "Wrapping",
    title: 'flexWrap: "wrap"',
    note: "Two 300px tiles don't fit side by side in 480, so the second starts a new line. The row hugs both lines.",
    build: (root) => {
      root.setAttrs({ flexDirection: "column" });
      const row = new Block({ name: "row", flexWrap: "wrap", background: "#30363d" });
      row.add(new Block({ name: "a", width: 300, height: 50, background: "#4ea1ff" }));
      row.add(new Block({ name: "b", width: 300, height: 50, background: "#7ee787" }));
      root.add(row);
    },
    expect: (p) => {
      expect(p.box(".row")).toMatchObject({ width: 480, height: 100 });
      expect(p.box(".b")).toMatchObject({ x: 0, y: 50 });
      p.expectColor(400, 75, "#30363d");
    },
  },
  {
    id: "wrap-gaps",
    group: "Wrapping",
    title: "rowGap: 30, columnGap: 10",
    note: "rowGap is the space between the lines, columnGap the space between items on one.",
    build: (root) => {
      root.setAttrs({ flexWrap: "wrap", rowGap: 30, columnGap: 10, height: 130 });
      root.add(new Block({ name: "a", width: 200, height: 50, background: "#4ea1ff" }));
      root.add(new Block({ name: "b", width: 200, height: 50, background: "#7ee787" }));
      root.add(new Block({ name: "c", width: 200, height: 50, background: "#ff6b4e" }));
    },
    expect: (p) => {
      expect(p.box(".b")).toMatchObject({ x: 210, y: 0 });
      expect(p.box(".c")).toMatchObject({ x: 0, y: 80 });
    },
  },
  {
    id: "wrap-gap-override",
    group: "Wrapping",
    title: "gap: 20, rowGap: 0",
    note: "gap covers both directions, and rowGap or columnGap replaces it in one.",
    build: (root) => {
      root.setAttrs({ flexWrap: "wrap", gap: 20, rowGap: 0, height: 100 });
      root.add(new Block({ name: "a", width: 200, height: 50, background: "#4ea1ff" }));
      root.add(new Block({ name: "b", width: 200, height: 50, background: "#7ee787" }));
      root.add(new Block({ name: "c", width: 200, height: 50, background: "#ff6b4e" }));
    },
    expect: (p) => {
      expect(p.box(".b")).toMatchObject({ x: 220, y: 0 });
      expect(p.box(".c")).toMatchObject({ x: 0, y: 50 });
    },
  },
  {
    id: "wrap-reverse",
    group: "Wrapping",
    title: 'flexWrap: "wrap-reverse"',
    note: "The first line is the bottom one, and items sit at the bottom of their line.",
    build: (root) => {
      root.setAttrs({ flexWrap: "wrap-reverse", alignItems: "flex-start" });
      root.add(new Block({ name: "a", width: 300, height: 50, background: "#4ea1ff" }));
      root.add(new Block({ name: "b", width: 300, height: 50, background: "#7ee787" }));
    },
    expect: (p) => {
      expect(p.box(".a").y).toBe(190);
      expect(p.box(".b").y).toBe(70);
    },
  },
  {
    id: "wrap-justify",
    group: "Wrapping",
    title: 'flexWrap: "wrap", justifyContent: "center"',
    note: "Each line shares out its own free space.",
    build: (root) => {
      root.setAttrs({ flexWrap: "wrap", justifyContent: "center", height: 100 });
      root.add(new Block({ name: "a", width: 200, height: 50, background: "#4ea1ff" }));
      root.add(new Block({ name: "b", width: 200, height: 50, background: "#7ee787" }));
      root.add(new Block({ name: "c", width: 200, height: 50, background: "#ff6b4e" }));
    },
    expect: (p) => {
      expect(p.box(".a").x).toBe(40);
      expect(p.box(".b").x).toBe(240);
      expect(p.box(".c").x).toBe(140);
    },
  },
  {
    id: "wrap-align",
    group: "Wrapping",
    title: 'flexWrap: "wrap", alignItems: "center"',
    note: "Items line up within their own line. The two lines share the 80px left over.",
    build: (root) => {
      root.setAttrs({ flexWrap: "wrap", alignItems: "center" });
      root.add(new Block({ name: "a", width: 240, height: 20, background: "#4ea1ff" }));
      root.add(new Block({ name: "b", width: 240, height: 80, background: "#7ee787" }));
      root.add(new Block({ name: "c", width: 240, height: 80, background: "#ff6b4e" }));
    },
    expect: (p) => {
      expect(p.box(".a").y).toBe(50);
      expect(p.box(".b").y).toBe(20);
      expect(p.box(".c").y).toBe(140);
    },
  },
  {
    id: "wrap-grow",
    group: "Wrapping",
    title: 'flexWrap: "wrap" with flexGrow: 1',
    note: "Each line fills itself: two tiles share the first, and the third gets one alone.",
    build: (root) => {
      root.setAttrs({ flexWrap: "wrap", height: 100 });
      for (const [name, background] of [
        ["a", "#4ea1ff"],
        ["b", "#7ee787"],
        ["c", "#ff6b4e"],
      ] as const) {
        root.add(new Block({ name, flexBasis: 200, flexGrow: 1, height: 50, background }));
      }
    },
    expect: (p) => {
      expect(p.box(".a").width).toBe(240);
      expect(p.box(".b")).toMatchObject({ x: 240, width: 240 });
      expect(p.box(".c")).toMatchObject({ x: 0, y: 50, width: 480 });
    },
  },
  {
    id: "wrap-column",
    group: "Wrapping",
    title: 'flexDirection: "column", flexWrap: "wrap"',
    note: "A column wraps at its height, and the next line is a column beside it.",
    build: (root) => {
      root.setAttrs({ flexDirection: "column", flexWrap: "wrap" });
      root.add(new Block({ name: "a", width: 100, height: 150, background: "#4ea1ff" }));
      root.add(new Block({ name: "b", width: 100, height: 150, background: "#7ee787" }));
    },
    expect: (p) => {
      expect(p.box(".a")).toMatchObject({ x: 0, y: 0 });
      // 280 left over, shared by the two columns.
      expect(p.box(".b")).toMatchObject({ x: 240, y: 0 });
    },
  },
  {
    id: "wrap-column-text",
    group: "Wrapping",
    title: 'flexDirection: "column", flexWrap: "wrap" with text',
    note: "The text has the whole width of the column, so it stays on one line. The box starts right below it.",
    build: (root) => {
      root.setAttrs({ flexDirection: "column", flexWrap: "wrap" });
      const text = "Some longer words that wrap over lines";
      root.add(new Text({ name: "a", text, fontSize: 24, lineHeight: 1, fill: "#e6edf3" }));
      root.add(new Block({ name: "b", height: 50, background: "#7ee787" }));
    },
    expect: (p) => {
      expect(p.box(".a")).toMatchObject({ x: 0, y: 0, width: 480, height: 24 });
      expect(p.box(".b")).toMatchObject({ x: 0, y: 24, width: 480 });
    },
  },
  {
    id: "wrap-rtl",
    group: "Wrapping",
    title: 'flexWrap: "wrap", direction: "rtl"',
    note: "Lines start at the right. The gaps keep their meaning.",
    build: (root) => {
      root.setAttrs({ flexWrap: "wrap", direction: "rtl", rowGap: 30, columnGap: 10, height: 130 });
      root.add(new Block({ name: "a", width: 200, height: 50, background: "#4ea1ff" }));
      root.add(new Block({ name: "b", width: 200, height: 50, background: "#7ee787" }));
      root.add(new Block({ name: "c", width: 200, height: 50, background: "#ff6b4e" }));
    },
    expect: (p) => {
      expect(p.box(".a").x).toBe(280);
      expect(p.box(".b").x).toBe(70);
      expect(p.box(".c")).toMatchObject({ x: 280, y: 80 });
    },
  },
  {
    id: "wrap-tags",
    group: "Wrapping",
    title: "a list of tags",
    note: "Each tag is as wide as its label, and as many as fit share a line.",
    build: (root) => {
      root.setAttrs({ flexDirection: "column" });
      const list = new Block({ name: "list", flexWrap: "wrap", gap: 10, padding: 10 });
      for (const label of ["layout", "animation", "typography", "video", "canvas", "timeline"]) {
        const tag = new Block({ name: "tag", padding: [4, 12], background: "#4ea1ff" });
        tag.add(new Text({ text: label, fontSize: 24, fill: "#101820" }));
        list.add(tag);
      }
      root.add(list);
    },
    expect: (p) => {
      const tags = p.boxes(".tag");
      const right = Math.max(...tags.map((t) => t.x + t.width));
      expect(right).toBeLessThanOrEqual(470);
      expect(new Set(tags.map((t) => t.height)).size).toBe(1);
      const lines = new Set(tags.map((t) => t.y)).size;
      expect(lines).toBeGreaterThan(1);
      const height = tags[0]?.height ?? 0;
      expect(p.box(".list").height).toBe(20 + lines * height + (lines - 1) * 10);
    },
  },
];
