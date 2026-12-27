import { expect } from "vitest";
import { Block, type BlockConfig, Rect } from "../../src/index.js";
import { PAGE_BG } from "../harness.js";
import type { LayoutCase } from "../types.js";

const CARD = "#ffee00";
const KID = "#4ea1ff";
const EDGE = "#dd3333";

/**
 * A 240x120 card centred in the canvas (x 120..360, y 60..180) with one child
 * that overflows every edge. The probe points were checked against the same
 * boxes built from divs in Chrome.
 */
function card(root: Block, config: BlockConfig): void {
  root.setAttrs({ flexDirection: "row", justifyContent: "center", alignItems: "center" });
  const block = new Block({ name: "card", width: 240, height: 120, background: CARD, ...config });
  block.add(
    new Rect({ name: "kid", width: 400, height: 280, margin: -80, flexShrink: 0, fill: KID }),
  );
  root.add(block);
}

export const overflowCases: LayoutCase[] = [
  {
    id: "overflow-visible",
    group: "Overflow",
    title: 'overflow: "visible"',
    note: "The default. A child bigger than the card paints past it, corners included.",
    build: (root) => {
      card(root, { cornerRadius: 40 });
    },
    expect: (p) => {
      p.expectColor(100, 120, KID);
      p.expectColor(123, 63, KID);
    },
  },
  {
    id: "overflow-hidden-rounded",
    group: "Overflow",
    title: 'overflow: "hidden" with cornerRadius',
    note: "The child is cut to the card's rounded outline. Its layout box keeps its full size.",
    build: (root) => {
      card(root, { overflow: "hidden", cornerRadius: 40 });
    },
    expect: (p) => {
      p.expectColor(100, 120, PAGE_BG);
      p.expectColor(128, 68, PAGE_BG);
      p.expectColor(136, 76, KID);
      p.expectColor(240, 62, KID);
      expect(p.box(".kid")).toMatchObject({ width: 400, height: 280 });
    },
  },
  {
    id: "overflow-hidden-border",
    group: "Overflow",
    title: 'overflow: "hidden" inside a border',
    note: "Children are cut to the padding box, so the border stays whole. The inner corner's radius is the outer one less the border.",
    build: (root) => {
      card(root, { overflow: "hidden", cornerRadius: 40, borderSize: 10, borderColor: EDGE });
    },
    expect: (p) => {
      p.expectColor(125, 120, EDGE);
      p.expectColor(240, 65, EDGE);
      p.expectColor(135, 75, EDGE);
      p.expectColor(142, 82, KID);
      p.expectColor(133, 120, KID);
    },
  },
  {
    id: "overflow-hidden-border-uneven",
    group: "Overflow",
    title: "uneven borders give elliptical inner corners",
    note: "A 30px left border beside an 8px top one narrows the inner corner more across than down.",
    build: (root) => {
      card(root, {
        overflow: "hidden",
        cornerRadius: 50,
        borderSize: [8, 8, 8, 30],
        borderColor: [EDGE, "#33aa33", "#aa33aa", "#222222"],
      });
    },
    expect: (p) => {
      p.expectColor(240, 64, EDGE);
      p.expectColor(356, 120, "#33aa33");
      p.expectColor(240, 176, "#aa33aa");
      p.expectColor(135, 120, "#222222");
      p.expectColor(152, 80, "#222222");
      p.expectColor(160, 84, KID);
    },
  },
  {
    id: "overflow-hidden-shadow",
    group: "Overflow",
    title: 'overflow: "hidden" keeps the shadow',
    note: "The card's own shadow falls outside the box and is not cut.",
    build: (root) => {
      card(root, {
        overflow: "hidden",
        cornerRadius: 40,
        shadow: { color: "#000000", blur: 0, offsetX: 15, offsetY: 15, opacity: 1 },
      });
    },
    expect: (p) => {
      p.expectColor(368, 120, "#000000");
      p.expectColor(240, 188, "#000000");
      p.expectColor(240, 120, KID);
      p.expectColor(110, 120, PAGE_BG);
    },
  },
  {
    id: "overflow-hidden-large-corner",
    group: "Overflow",
    title: "a corner bigger than half the card",
    note: "Two 120px top corners make a dome. Background, border and clip share one outline.",
    build: (root) => {
      card(root, {
        overflow: "hidden",
        cornerRadius: [120, 120, 0, 0],
        borderSize: 8,
        borderColor: EDGE,
      });
    },
    expect: (p) => {
      p.expectColor(145, 85, PAGE_BG);
      p.expectColor(156, 96, EDGE);
      p.expectColor(164, 104, KID);
      p.expectColor(240, 176, EDGE);
    },
  },
];
