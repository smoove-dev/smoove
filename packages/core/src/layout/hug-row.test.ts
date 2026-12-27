import { describe, expect, it } from "vitest";
import { Block } from "./block.js";
import { Flex } from "./flex/flex.js";
import type { Justify } from "./flex/types.js";
import { Rect } from "./shapes.js";
import { Text } from "./text/text.js";

const rect = (width: number, height: number) => new Rect({ width, height });

describe("a reversed container with no main size of its own", () => {
  it("hugs a row-reverse and lays it out from the right", () => {
    const row = new Flex({ flexDirection: "row-reverse", gap: 10, padding: [0, 3, 0, 7] });
    const first = rect(50, 20);
    const last = rect(70, 30);
    row.add(first);
    row.add(last);
    row.computeLayout();
    expect(row.width()).toBe(140);
    expect([last.x(), first.x()]).toEqual([7, 87]);
    expect([last.width(), first.width()]).toEqual([70, 50]);
  });

  it("hugs a column-reverse and lays it out from the bottom", () => {
    const column = new Block({ flexDirection: "column-reverse", gap: 10 });
    const first = rect(50, 20);
    const last = rect(70, 30);
    column.add(first);
    column.add(last);
    column.computeLayout();
    expect(column.height()).toBe(60);
    expect([last.y(), first.y()]).toEqual([0, 40]);
  });

  // The container gets its size from the parent, so there is free space to share.
  it.each<[Justify | undefined, number[]]>([
    [undefined, [250, 180]],
    ["flex-start", [250, 180]],
    ["center", [160, 90]],
    ["flex-end", [70, 0]],
    ["space-between", [250, 0]],
  ])("justifies %s from the right when stretched", (justifyContent, expected) => {
    const page = new Flex({ width: 300, flexDirection: "column" });
    const row = new Flex({ flexDirection: "row-reverse", justifyContent });
    const kids = [rect(50, 20), rect(70, 20)];
    for (const kid of kids) row.add(kid);
    page.add(row);
    page.computeLayout();
    expect(row.width()).toBe(300);
    expect(kids.map((kid) => kid.x())).toEqual(expected);
  });

  it("keeps a lone space-between child on the right", () => {
    const page = new Flex({ width: 300, flexDirection: "column" });
    const row = new Flex({ flexDirection: "row-reverse", justifyContent: "space-between" });
    const only = rect(50, 20);
    row.add(only);
    page.add(row);
    page.computeLayout();
    expect(only.x()).toBe(250);
  });
});

it("keeps a label in a row on one line when its width isn't a whole pixel", () => {
  for (let fontSize = 11; fontSize <= 40; fontSize++) {
    const row = new Flex({ width: 600 });
    const label = new Text({ text: "Hello world", fontSize, lineHeight: 1 });
    row.add(rect(40, 10));
    row.add(label);
    row.computeLayout();
    expect(label.height(), `${fontSize}px label`).toBe(fontSize);
    expect(label.measure().lines, `${fontSize}px label`).toHaveLength(1);
  }
});

it.each([
  ["center", 15],
  ["flex-end", 20],
] as const)("keeps a %s child inside the border of a hugging Block", (alignItems, y) => {
  const row = new Block({ width: 300, alignItems, borderSize: 10 });
  const short = rect(50, 20);
  row.add(short);
  row.add(rect(50, 30));
  row.computeLayout();
  expect(row.height()).toBe(50);
  expect(short.y()).toBe(y);
});
