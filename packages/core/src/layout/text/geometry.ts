import type Konva from "konva";
import { stringToArray } from "konva/lib/shapes/Text.js";
import type { BidiLayout } from "./line-text.js";
import type { TextAlign, TextConfig } from "./types.js";

/** Keys consumed by the wrapper; everything else is forwarded to the Group. */
const TEXT_KEYS = [
  "text",
  "maxWidth",
  "maxHeight",
  "fontSize",
  "fontFamily",
  "fontStyle",
  "font",
  "fill",
  "align",
  "direction",
  "lineHeight",
  "letterSpacing",
  "padding",
  "wrap",
  "ellipsis",
  "fitText",
  "maxLines",
  "trimBy",
  "typewriter",
  "highlights",
  "flexGrow",
  "flexShrink",
  "flexBasis",
  "alignSelf",
  "margin",
] as const;

export function pickKonvaConfig(config: TextConfig): Konva.GroupConfig {
  const out: Record<string, unknown> = { ...config };
  for (const k of TEXT_KEYS) delete out[k];
  // width/height pass through untouched: `Sized` reads `%`/`"auto"` off them.
  return out as Konva.GroupConfig;
}

/** Per-line slice of the displayed text, with char offsets and rendered width. */
export type LineRange = { start: number; end: number; width: number };

/** Cached layout used by highlight/cursor/fade positioning. */
export type Geometry = {
  chars: string[];
  ranges: LineRange[];
  lineH: number;
  pad: number;
  textAreaW: number;
  align: TextAlign;
  /** Visual-order layout; `null` when the text can only read left to right. */
  bidi: BidiLayout | null;
  /** How many lines the ink of a line reaches into, up or down. Worked out when needed. */
  spill?: number;
};

/** Left offset of a line within the text area. */
export function alignOffset(
  align: TextAlign,
  areaWidth: number,
  lineWidth: number,
  rtl: boolean,
): number {
  if (align === "center") return (areaWidth - lineWidth) / 2;
  if (align === "right") return areaWidth - lineWidth;
  // A justified line fills the area, except the last of a paragraph.
  if (align === "justify" && rtl) return areaWidth - lineWidth;
  return 0;
}

/** Map Konva's wrapped lines back to char offsets in the text they came from. */
export function mapLines(
  text: string,
  lines: readonly { text: string; width: number }[],
): { chars: string[]; ranges: LineRange[] } {
  const chars = stringToArray(text);
  const ranges: LineRange[] = [];
  let i = 0;
  for (const ln of lines) {
    const glyphs = stringToArray(ln.text);
    // Skip the single space Konva consumes at a soft wrap (never the line's own glyphs).
    while (
      i < chars.length &&
      chars[i] === " " &&
      (glyphs.length === 0 || chars[i] !== glyphs[0])
    ) {
      i++;
    }
    const start = i;
    i += glyphs.length;
    ranges.push({ start, end: i, width: ln.width });
    if (chars[i] === "\n") i++;
  }
  return { chars, ranges };
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Pull back index `k` to the end of the previous word (last whitespace). */
export function snapToWord(chars: string[], k: number): number {
  for (let i = k - 1; i > 0; i--) {
    if (chars[i] === " " || chars[i] === "\n") return i;
  }
  return k;
}

/**
 * Word boundaries over `chars`: `wordEnds[j]` is the char index just past word
 * j (== start of word j+1, trailing whitespace included), and `charWord[k]` is
 * the word index char k belongs to.
 */
export function buildWordIndex(chars: string[]): { wordEnds: number[]; charWord: number[] } {
  const wordEnds: number[] = [];
  const charWord: number[] = new Array(chars.length).fill(0);
  let word = 0;
  let inWord = false;
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i];
    const space = c === " " || c === "\n" || c === "\t";
    charWord[i] = word;
    if (!space) {
      inWord = true;
    } else if (inWord && space) {
      // End the word at the first trailing space; absorb the run into it.
      wordEnds.push(i + 1);
      word++;
      inWord = false;
    } else {
      // Leading/extra whitespace stays with the upcoming word.
    }
  }
  if (inWord) wordEnds.push(chars.length);
  return { wordEnds, charWord };
}
