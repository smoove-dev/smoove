import { expect } from "vitest";
import { type HighlightConfig, measure, Text } from "../../src/index.js";
import type { CaseProbe, LayoutCase } from "../types.js";

/**
 * Visual cases for text that reads right to left. Glyph widths depend on the
 * machine's fonts, so each word is marked with its own colour and the
 * assertions read the order of the colours off the rendered line.
 */

/** The mark colours met walking a line left to right, without repeats. */
function colourOrder(p: CaseProbe, line: number, palette: string[]): string[] {
  const l = measure(p.node(".t")).lines?.[line];
  if (!l) throw new Error(`no line ${line}`);
  const y = Math.round(l.y + 2);
  const seen: string[] = [];
  for (let x = Math.ceil(l.x) + 1; x < l.x + l.width - 1; x++) {
    const at = p.at(x, y);
    if (palette.includes(at) && !seen.includes(at)) seen.push(at);
  }
  return seen;
}

const RED = "#ff6b4e";
const GREEN = "#2ea043";
const BLUE = "#1f6feb";
const PALETTE = [RED, GREEN, BLUE];

export const directionCases: LayoutCase[] = [
  {
    id: "text-direction-hebrew",
    group: "Text direction",
    title: "Hebrew reads from the right",
    note: "First, second and third word are red, green and blue: the first one starts the line at the right edge.",
    build: (root) => {
      root.setAttrs({ flexDirection: "column", padding: 20 });
      root.add(
        new Text({
          name: "t",
          text: "שלום לכל העולם!",
          direction: "rtl",
          fontSize: 40,
          lineHeight: 1.4,
          fill: "#ffffff",
          highlights: [
            { start: 0, end: 4, background: "#ff6b4e" },
            { start: 5, end: 8, background: "#2ea043" },
            { start: 9, end: 14, background: "#1f6feb" },
          ],
        }),
      );
    },
    expect: (p) => {
      expect(colourOrder(p, 0, PALETTE)).toEqual([BLUE, GREEN, RED]);
      const line = measure(p.node(".t")).lines?.[0];
      expect((line?.x ?? 0) + (line?.width ?? 0)).toBeCloseTo(460, 0);
    },
  },
  {
    id: "text-direction-arabic",
    group: "Text direction",
    title: "Arabic stays joined under a coloured run",
    note: "The mark and the text colour cover two letters in the middle of a word without breaking the word apart.",
    build: (root) => {
      root.setAttrs({ flexDirection: "column", padding: 20 });
      root.add(
        new Text({
          name: "t",
          text: "مرحبا بالعالم",
          direction: "rtl",
          fontSize: 48,
          lineHeight: 1.5,
          fill: "#ffffff",
          highlights: [
            { start: 2, end: 4, background: "#ff6b4e", color: "#101820" },
            { start: 6, end: 13, background: "#1f6feb" },
          ],
        }),
      );
    },
    expect: (p) => {
      expect(colourOrder(p, 0, PALETTE)).toEqual([BLUE, RED]);
    },
  },
  {
    id: "text-direction-mixed",
    group: "Text direction",
    title: "Hebrew and English in one paragraph",
    note: "English words keep reading left to right, but take their place in a line that starts at the right, on every wrapped line.",
    build: (root) => {
      root.setAttrs({ flexDirection: "column", padding: 20 });
      const text = "כותבים composition אחד ומקבלים וידאו עם React וגם TypeScript (חינם).";
      const mark = (word: string, background: string): HighlightConfig => {
        const start = text.indexOf(word);
        return { start, end: start + word.length, background };
      };
      root.add(
        new Text({
          name: "t",
          text,
          direction: "rtl",
          fontSize: 28,
          lineHeight: 1.5,
          fill: "#ffffff",
          highlights: [
            mark("כותבים", "#ff6b4e"),
            mark("composition", "#2ea043"),
            mark("אחד", "#1f6feb"),
          ],
        }),
      );
    },
    expect: (p) => {
      expect(colourOrder(p, 0, PALETTE)).toEqual([BLUE, GREEN, RED]);
      expect((measure(p.node(".t")).lines ?? []).length).toBeGreaterThan(1);
    },
  },
  {
    id: "text-direction-typewriter",
    group: "Text direction",
    title: "a typewriter follows the reading order",
    note: "The Hebrew word appears first, at the right; the English word then types left to right in its final place.",
    frames: [3, 6],
    build: (root) => {
      root.setAttrs({ flexDirection: "column", padding: 20 });
      root.add(
        new Text({
          name: "t",
          text: "שלום world",
          direction: "rtl",
          fontSize: 56,
          lineHeight: 1.4,
          fill: "#ffffff",
          typewriter: { step: 1, cursor: { color: "#ff6b4e", width: 4, blink: false } },
        }),
      );
    },
    expect: (p, frame) => {
      const line = measure(p.node(".t")).lines?.[0];
      if (!line) throw new Error("no line");
      const y = Math.round(line.y + 2);
      let caret = 0;
      for (let x = 0; x < 480; x++) if (p.at(x, y) === RED) caret = Math.max(caret, x);
      // Hebrew typed: the caret waits right of the English word's place. Two
      // English letters later it is near the left edge, after the "o".
      const share = (caret - line.x) / line.width;
      if (frame === 3) expect(share).toBeGreaterThan(0.45);
      else expect(share).toBeLessThan(0.4);
      expect(share).toBeGreaterThan(0.05);
    },
  },
];
