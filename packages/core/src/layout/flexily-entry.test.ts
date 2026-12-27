import { expect, it } from "vitest";
import { Flex } from "./flex/flex.js";
import { Rect } from "./shapes.js";
import { Text } from "./text/text.js";

// Guards the `flexily/classic` import. The default `flexily` entry lays these
// rows out wrong (checked in 0.8.1 and 0.8.5): when a row hugs its height, it
// re-measures the shorter text and loses the width the row gave it.
// `image-grow.test.ts` covers a third difference.

function iconRow(label: Text): void {
  const row = new Flex({ width: 600 });
  row.add(new Rect({ width: 40, height: 40 }));
  row.add(label);
  row.computeLayout();
}

it("keeps a growing label as wide as the space left in the row", () => {
  const label = new Text({ text: "Hello world", fontSize: 20, flexGrow: 1 });
  iconRow(label);
  expect(label.width()).toBe(560);
  expect(label.height()).toBe(20);
});

it("doesn't take a label's margin out of its own width", () => {
  const plain = new Text({ text: "Hello world", fontSize: 20 });
  const spaced = new Text({ text: "Hello world", fontSize: 20, margin: [0, 0, 0, 12] });
  iconRow(plain);
  iconRow(spaced);
  expect(spaced.width()).toBe(plain.width());
  expect(spaced.height()).toBe(20);
});
