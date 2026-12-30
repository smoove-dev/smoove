import type { Context } from "konva/lib/Context.js";
import { Text as KonvaText, stringToArray } from "konva/lib/shapes/Text.js";
import Konva from "../../konva.js";
import {
  type BidiLine,
  type LineMetrics,
  layoutLine,
  needsBidi,
  resolveLevels,
  takesSpacing,
} from "./bidi.js";
import { canvasFont } from "./font-family.js";
import { alignOffset, type LineRange, mapLines } from "./geometry.js";
import { baselineOffset } from "./ink.js";
import type { TextAlign, TextDirection } from "./types.js";

/** The displayed text in visual order, one entry per wrapped line. */
export type BidiLayout = LineMetrics & { ranges: LineRange[]; lines: BidiLine[] };

/** How far a reveal has come: whole lines from the top, then part of the next one. */
export type Shown = {
  lines: number;
  /** What to show of the line after them, in the text's own space. */
  part: { x: number; y: number; width: number; height: number }[];
};

/**
 * The `Konva.Text` inside a smoove `Text`: same wrapping, but a line that can
 * change order is placed run by run, from the layout that highlights, reveal
 * and caret also read.
 *
 * Konva hands a whole line to `fillText` and lets the canvas order it, which
 * leaves nobody able to say where a given word landed. With letter spacing it
 * draws letter by letter in stored order, which reverses Hebrew and separates
 * Arabic. A run reads one way only, so the canvas has nothing left to reorder,
 * but still shapes and mirrors it.
 */
export class LineText extends KonvaText {
  private _bidi?: BidiLayout | null;

  baseDirection(): TextDirection {
    return this.direction() === "rtl" ? "rtl" : "ltr";
  }

  /** `align`, or the side the text starts on when none was given. */
  resolvedAlign(): TextAlign {
    const align = this.attrs.align as TextAlign | undefined;
    return align ?? (this.baseDirection() === "rtl" ? "right" : "left");
  }

  /** Visual-order layout, or `null` when the text can only read left to right. */
  bidiLayout(): BidiLayout | null {
    if (this._bidi === undefined) this._bidi = this._layoutBidi();
    return this._bidi;
  }

  private _layoutBidi(): BidiLayout | null {
    const direction = this.baseDirection();
    if (!needsBidi(this.text(), direction)) return null;
    const { chars, ranges } = mapLines(this.text(), this.textArr);
    const metrics: LineMetrics = {
      chars,
      measure: (s) => (s ? this.measureSize(s).width : 0),
      letterSpacing: this.letterSpacing(),
    };
    const levels = resolveLevels(chars, direction);
    const area = this.width() - this.padding() * 2;
    const justify = this.resolvedAlign() === "justify";
    const lines = ranges.map((r, i) =>
      layoutLine(
        metrics,
        r,
        levels,
        direction,
        justify && !this.textArr[i]?.lastInParagraph ? area : null,
      ),
    );
    return { ...metrics, ranges, lines };
  }

  /** How many letters of `s` get letter spacing. */
  spacedCount(s: string): number {
    const chars = stringToArray(s);
    return needsBidi(s, "ltr") ? chars.filter(takesSpacing).length : chars.length;
  }

  override _getContextFont(): string {
    return canvasFont(this);
  }

  override _setTextData(): void {
    super._setTextData();
    this._bidi = undefined;
  }

  override _getTextWidth(s: string): number {
    const width = super._getTextWidth(s);
    const spacing = this.letterSpacing();
    if (!spacing || !needsBidi(s, "ltr")) return width;
    return width + spacing * (this.spacedCount(s) - s.length);
  }

  override _sceneFunc(context: Context): void {
    const shown = this.attrs.shown as Shown | undefined;
    if (!shown) {
      this.drawLines(context, 0, this.textArr.length);
      return;
    }
    const { lines, part } = shown;
    if (lines > 0) this.drawLines(context, 0, lines);
    if (part.length === 0) return;
    context.save();
    context.beginPath();
    for (const r of part) context.rect(r.x, r.y, r.width, r.height);
    context.clip();
    this.drawLines(context, lines, lines + 1);
    context.restore();
  }

  /** Show only what a reveal has reached, or all of it. */
  showOnly(shown: Shown | null): void {
    this.setAttr("shown", shown);
  }

  /** Draw the wrapped lines `[from, to)` where they belong, in `fill` if given. */
  drawLines(context: Context, from: number, to: number, fill?: string): void {
    const { attrs, textArr } = this;
    const own = { fill: attrs.fill, fillPriority: attrs.fillPriority };
    // Written past the setters: this lasts for one draw and is not a change.
    if (fill !== undefined) Object.assign(attrs, { fill, fillPriority: "color" });
    try {
      const layout = this.text() ? this.bidiLayout() : null;
      if (layout) {
        this._drawBidi(context, layout, from, to);
        return;
      }
      // Unset, the canvas would take the direction of the page around it, and
      // a render on the server has no page.
      context.setAttr("direction", "ltr");
      if (from > 0 || to < textArr.length) {
        // Konva draws every line it holds, from the top.
        this.textArr = textArr.slice(from, to);
        context.translate(0, from * this.fontSize() * this.lineHeight());
      }
      super._sceneFunc(context);
    } finally {
      this.textArr = textArr;
      if (fill !== undefined) Object.assign(attrs, own);
    }
  }

  private _drawBidi(context: Context, layout: BidiLayout, from: number, to: number): void {
    const pad = this.padding();
    const area = this.width() - pad * 2;
    const lineH = this.fontSize() * this.lineHeight();
    const legacy = (Konva as unknown as { legacyTextRendering?: boolean }).legacyTextRendering;
    const baseline = legacy ? lineH / 2 : baselineOffset(this, lineH);
    context.setAttr("font", this._getContextFont());
    context.setAttr("textBaseline", legacy ? "middle" : "alphabetic");
    context.setAttr("textAlign", "left");
    layout.lines.slice(from, to).forEach((line, i) => {
      const x = pad + alignOffset(this.resolvedAlign(), area, line.width, line.rtl);
      for (const piece of line.pieces) {
        context.setAttr("direction", piece.rtl ? "rtl" : "ltr");
        if (!piece.text) continue;
        this._partialText = piece.text;
        this._partialTextX = x + piece.textX;
        this._partialTextY = pad + (from + i) * lineH + baseline;
        context.fillStrokeShape(this);
      }
    });
  }
}
