import bidiFactory, { type Bidi } from "bidi-js";
import type { LineRange } from "./geometry.js";
import type { TextDirection } from "./types.js";

/**
 * Right-to-left letters, Arabic digits, and the invisible marks that force a
 * direction. Text with none of these in a left-to-right base has one order, so
 * it never enters this module. The surrogates lead the right-to-left scripts
 * outside the BMP.
 */
const REORDERS =
  /[\u0590-\u08ff\u200f\u202a-\u202e\u2066-\u2069\ufb1d-\ufdff\ufe70-\ufeff\ud802\ud803\ud83a\ud83b]/;

/** Invisible direction controls. Already applied by the time a run is drawn. */
const CONTROLS = /[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;

const CURSIVE_SCRIPT =
  /^(?:\u0640|\p{Script=Arabic}|\p{Script=Syriac}|\p{Script=Mandaic}|\p{Script=Nko})/u;
const JOINER = /^[\u200c\u200d]/;
const LETTER = /^\p{L}/u;
const INVISIBLE = /^\p{Cf}/u;

/** Arabic letters that never connect to the letter after them. */
const RIGHT_JOINING =
  /^[\u0621-\u0625\u0627\u0629\u062f-\u0632\u0648\u0671-\u0673\u0675-\u0677\u0688-\u0699\u06c0\u06c3-\u06cb\u06cd\u06cf\u06d2\u06d3\u06d5\u06ee\u06ef]/;

/** Stretches the connection between two joined letters. */
const TATWEEL = "\u0640";

/** Whether `text` can come out in a different order than it is stored in. */
export function needsBidi(text: string, direction: TextDirection): boolean {
  return direction === "rtl" || REORDERS.test(text);
}

/** A letter that connects to its neighbours, or a joiner between two of them. */
function isCursive(char: string): boolean {
  return JOINER.test(char) || (CURSIVE_SCRIPT.test(char) && LETTER.test(char));
}

/**
 * Whether letter spacing applies after `char`. Spacing would pull joined
 * letters apart, so cursive scripts ignore it, as CSS asks. (Chrome's canvas
 * does the same; skia's does not, so neither is left to decide.)
 */
export function takesSpacing(char: string): boolean {
  return !isCursive(char) && !INVISIBLE.test(char);
}

/** Whether the letters either side of a boundary connect across it. */
function joins(before: string | undefined, after: string | undefined): boolean {
  if (!before || !after) return false;
  if (before.startsWith("\u200c") || after.startsWith("\u200c")) return false;
  return isCursive(before) && isCursive(after) && !RIGHT_JOINING.test(before);
}

let bidi: Bidi | null = null;

/**
 * One UTF-16 unit with the bidi class of `char`, so level indices are char
 * indices. bidi-js reads single units and calls every surrogate a
 * left-to-right letter, which would let an emoji reorder the words around it.
 */
function standIn(char: string): string {
  const code = char.codePointAt(0) ?? 0;
  if (code <= 0xffff) return char[0] ?? " ";
  if ((code >= 0x10800 && code <= 0x10fff) || (code >= 0x1e800 && code <= 0x1efff)) return "\u05d0";
  return /^[\p{S}\p{P}]/u.test(char) ? "\u263a" : "a";
}

// A highlight's sweep asks again for the text that was just laid out.
let lastKey = "";
let lastLevels: Uint8Array = new Uint8Array();

/** The embedding level of each char: odd reads right to left. */
export function resolveLevels(chars: string[], direction: TextDirection): Uint8Array {
  const key = `${direction}:${chars.join("")}`;
  if (key !== lastKey) {
    bidi ??= bidiFactory();
    lastLevels = bidi.getEmbeddingLevels(chars.map(standIn).join(""), direction).levels;
    lastKey = key;
  }
  return lastLevels;
}

/** Whether `[lo, hi)` reads right to left even though the text around it doesn't. */
export function readsRtl(chars: string[], lo: number, hi: number): boolean {
  if (!needsBidi(chars.slice(lo, hi).join(""), "ltr")) return false;
  const levels = resolveLevels(chars, "ltr");
  let letters = false;
  for (let i = Math.max(0, lo); i < Math.min(hi, chars.length); i++) {
    if (/^[\s\p{Cf}]/u.test(chars[i] ?? "")) continue;
    if (!levels[i]) return false;
    letters = true;
  }
  return letters;
}

/** Consecutive chars that read in one direction. */
type Run = { start: number; end: number; level: number };

/**
 * The runs of one wrapped line, left to right on screen (UAX #9 rules L1 and
 * L2). bidi-js can do this step too, but it resets the trailing whitespace of
 * the wrong chars on every line after the first.
 */
export function visualRuns(
  chars: string[],
  levels: Uint8Array,
  start: number,
  end: number,
  direction: TextDirection,
): Run[] {
  const base = direction === "rtl" ? 1 : 0;
  let trailing = end;
  while (trailing > start && /^[\s\p{Cf}]/u.test(chars[trailing - 1] ?? "")) trailing--;

  const runs: Run[] = [];
  for (let i = start; i < end; i++) {
    const level = i >= trailing ? base : (levels[i] ?? base);
    const last = runs.at(-1);
    if (last && last.level === level) last.end = i + 1;
    else runs.push({ start: i, end: i + 1, level });
  }

  const highest = runs.reduce((m, r) => Math.max(m, r.level), 0);
  for (let level = highest; level >= 1; level--) {
    for (let i = 0; i < runs.length; i++) {
      let j = i;
      while (j < runs.length && (runs[j]?.level ?? 0) >= level) j++;
      if (j > i + 1) runs.splice(i, j - i, ...runs.slice(i, j).reverse());
      i = j;
    }
  }
  return runs;
}

/** Chars drawn with one `fillText`, placed relative to the line's left edge. */
export type LinePiece = {
  start: number;
  end: number;
  rtl: boolean;
  /** Left edge of the piece, spacing included. */
  x: number;
  /** Glyph advance, without `gap`. */
  width: number;
  /** Letter spacing and justification after the piece, on its reading side. */
  gap: number;
  /** What to draw: the piece without its outer spaces, `""` for a blank one. */
  text: string;
  /** Left edge of `text`. */
  textX: number;
};

/** One wrapped line in visual order. */
export type BidiLine = { pieces: LinePiece[]; width: number; rtl: boolean };

export type LineMetrics = {
  chars: string[];
  /** Glyph advance of a string, without letter spacing. */
  measure: (s: string) => number;
  letterSpacing: number;
};

/** `[start, end)` as the canvas should see it. */
function drawnText(chars: string[], start: number, end: number): string {
  return chars.slice(start, end).join("").replace(CONTROLS, "");
}

/** Place the glyphs of one line. `justifyTo` stretches its spaces to that width. */
export function layoutLine(
  m: LineMetrics,
  range: LineRange,
  levels: Uint8Array,
  direction: TextDirection,
  justifyTo: number | null,
): BidiLine {
  const { chars, letterSpacing } = m;
  const place = (perSpace: number): BidiLine => {
    const pieces: LinePiece[] = [];
    let x = 0;
    for (const run of visualRuns(chars, levels, range.start, range.end, direction)) {
      const rtl = (run.level & 1) === 1;
      const parts: LinePiece[] = [];
      let i = run.start;
      while (i < run.end) {
        // Everything stays in one `fillText` unless a gap has to open up.
        const start = i++;
        const opens = (k: number): boolean =>
          (letterSpacing !== 0 && takesSpacing(chars[k] ?? "")) ||
          (perSpace !== 0 && chars[k] === " ");
        if (!opens(start)) while (i < run.end && !opens(i)) i++;
        const gap =
          (letterSpacing !== 0 && takesSpacing(chars[start] ?? "") ? letterSpacing : 0) +
          (chars[start] === " " ? perSpace : 0);
        const full = drawnText(chars, start, i);
        const width = m.measure(full);
        // Outer spaces are placed here, not by the canvas: skia hangs the ones
        // that end a right-to-left string outside the aligned text.
        const text = full.trim();
        const inset =
          text === full ? 0 : width - m.measure(rtl ? full.trimEnd() : full.trimStart());
        parts.push({ start, end: i, rtl, x: 0, width, gap, text, textX: inset + (rtl ? gap : 0) });
      }
      for (const part of rtl ? parts.reverse() : parts) {
        part.x = x;
        part.textX += x;
        x += part.width + part.gap;
        pieces.push(part);
      }
    }
    return { pieces, width: x, rtl: direction === "rtl" };
  };

  const natural = place(0);
  if (justifyTo === null) return natural;
  const spaces = chars.slice(range.start, range.end).filter((c) => c === " ").length;
  const extra = justifyTo - natural.width;
  return spaces > 0 && extra > 0 ? place(extra / spaces) : natural;
}

/**
 * How far into its piece the boundary before char `k` sits, in reading order.
 *
 * A right-to-left piece is measured from what is left of it, not from its
 * prefix: an Arabic letter widens to its final form when the string ends on
 * it, so prefix widths can even shrink. The remainder has the opposite
 * problem at its first letter, which a tatweel in front keeps joined.
 */
function advanceTo(m: LineMetrics, piece: LinePiece, k: number): number {
  if (k <= piece.start) return 0;
  if (k >= piece.end) return piece.width + piece.gap;
  let advance: number;
  if (piece.rtl) {
    const rest = drawnText(m.chars, k, piece.end);
    const joined = joins(m.chars[k - 1], m.chars[k]);
    advance =
      piece.width - (joined ? m.measure(TATWEEL + rest) - m.measure(TATWEEL) : m.measure(rest));
  } else {
    advance = m.measure(drawnText(m.chars, piece.start, k));
  }
  return Math.min(piece.width, Math.max(0, advance));
}

/** Line-relative x of the boundary before char `k` of a piece. */
function edge(m: LineMetrics, piece: LinePiece, k: number): number {
  const advance = advanceTo(m, piece, k);
  return piece.rtl ? piece.x + piece.width + piece.gap - advance : piece.x + advance;
}

/**
 * The parts of a line that `[lo, hi)` covers, left to right. More than one
 * when the range crosses a direction change and its chars are not neighbours
 * on screen.
 */
export function coveredSpans(
  m: LineMetrics,
  line: BidiLine,
  lo: number,
  hi: number,
): { x: number; w: number }[] {
  const out: { x: number; w: number }[] = [];
  for (const piece of line.pieces) {
    const from = Math.max(lo, piece.start);
    const to = Math.min(hi, piece.end);
    if (to <= from) continue;
    const a = edge(m, piece, from);
    const b = edge(m, piece, to);
    const x = Math.min(a, b);
    const w = Math.abs(b - a);
    const last = out.at(-1);
    if (last && x - (last.x + last.w) < 0.01) last.w = x + w - last.x;
    else out.push({ x, w });
  }
  return out;
}

/**
 * Where a caret sits once every char before `idx` is typed: the far side of
 * the last one, or the line's starting edge. `rtl` is the way it leans.
 */
export function caretEdge(
  m: LineMetrics,
  line: BidiLine,
  idx: number,
): { x: number; rtl: boolean } {
  const piece = line.pieces.find((p) => p.start < idx && idx <= p.end);
  if (!piece) return { x: line.rtl ? line.width : 0, rtl: line.rtl };
  return { x: edge(m, piece, idx), rtl: piece.rtl };
}
