import { Rect as KonvaRect } from "konva/lib/shapes/Rect.js";
import { stringToArray } from "konva/lib/shapes/Text.js";
import { findClip, findComposition, findSequence } from "../../engine/ancestry.js";
import Konva from "../../konva.js";
import { TICK_MARK } from "../../markers.js";
import {
  isKMContainer,
  type KMLayoutNode,
  type LayoutBox,
  type LocalMeasuredLine,
  type MeasureContext,
  resolveDirection,
  sameBox,
  startInSlot,
} from "../contract.js";
import { applySize, type FlexilyNode, parseSize, setTextWrapperMeasure } from "../flex/engine.js";
import { LayoutRecord } from "../flex/record.js";
import { type Measurement, type MeasureOptions, measure as measureNode } from "../measure.js";
import { declaredHeight, declaredWidth, Sized } from "../size.js";
import { caretEdge, coveredSpans, readsRtl } from "./bidi.js";
import { Font, type FontFaceRef } from "./font.js";
import { cssFontFamily } from "./font-family.js";
import { fontVersion } from "./font-version.js";
import {
  alignOffset,
  buildWordIndex,
  clamp,
  type Geometry,
  type LineRange,
  mapLines,
  pickKonvaConfig,
  snapToWord,
} from "./geometry.js";
import { type GlyphWindow, GlyphWindows } from "./glyph-windows.js";
import { baselineOffset, type LineInk, measureLineInk } from "./ink.js";
import { LineText } from "./line-text.js";
import type {
  FitConfig,
  HighlightConfig,
  TextAlign,
  TextConfig,
  TextDirection,
  TypewriterConfig,
} from "./types.js";

const ELLIPSIS = "…";
const BIG = 1e9;

/**
 * Build Konva's `fontStyle` string from a resolved face's weight + style. Konva
 * folds both into one canvas-font token, e.g. `"italic 700"`. `400`/`normal`
 * collapse to `"normal"`.
 */
function konvaFontStyle(weight: string, style: string): string {
  const parts: string[] = [];
  if (style !== "normal") parts.push(style);
  if (weight !== "400") parts.push(weight);
  return parts.length > 0 ? parts.join(" ") : "normal";
}

/** The CSS `font` shorthand for `document.fonts`: `<style/weight> <size>px <family>`. */
function fontShorthand(fontStyle: string, fontSize: number, fontFamily: string): string {
  return `${fontStyle || "normal"} ${fontSize || 16}px ${cssFontFamily(fontFamily)}`;
}

/**
 * Best-effort readiness for a bare `fontFamily` string. Canvas text does not
 * trigger `@font-face` loading, so an unsized `Text` measures against a fallback
 * face and clips (the recurring "Comfortaa → Rote" bug). In the browser we
 * actively request the face via `document.fonts.load(shorthand)`, which resolves
 * once the matching faces have loaded (and resolves harmlessly for a missing or
 * system font — it never rejects on an unknown family). It gets the text too: a
 * family split by `unicode-range` (Google Fonts) loads only the files covering
 * that text, or a space without it. Returns `null` off the browser (server
 * rendering registers faces up front, so measurement is already correct), when
 * those files are already loaded, or if the shorthand can't be built.
 */
function whenFontFamilyReady(
  fontStyle: string,
  fontSize: number,
  fontFamily: string,
  text: string,
): Promise<unknown> | null {
  const fonts = (globalThis as { document?: { fonts?: FontFaceSet } }).document?.fonts;
  if (!fonts?.load) return null;
  const shorthand = fontShorthand(fontStyle, fontSize, fontFamily);
  try {
    if (fonts.check(shorthand, text)) return null;
    return fonts.load(shorthand, text);
  } catch {
    return null;
  }
}

/** Whether a bare `fontFamily` has the faces `text` needs loaded, or null off the browser. */
function fontFamilyLoaded(
  fontStyle: string,
  fontSize: number,
  fontFamily: string,
  text: string,
): boolean | null {
  const fonts = (globalThis as { document?: { fonts?: FontFaceSet } }).document?.fonts;
  if (!fonts?.check) return null;
  try {
    return fonts.check(fontShorthand(fontStyle, fontSize, fontFamily), text);
  } catch {
    return null;
  }
}

/** One line's share of a char range, in node-local space. */
type Segment = { x: number; w: number; li: number; isStart: boolean; isEnd: boolean };

/** The text wrapped in its box: all that has to be measured, and none of what a frame reveals. */
type Wrapped = {
  geo: Geometry;
  /** The box it was wrapped in, {@link BIG} for none. */
  boxW: number;
  /** The width the glyphs are laid out in. */
  width: number;
  /** The width the text needs. */
  natural: number;
  height: number;
};

/** An intrinsic size, and the lines it came from when the reveal decides how many count. */
type Measured = { width: number; height: number; geo: Geometry | null };

/** How many widths to keep a size for. A layout asks for a few, the same ones every time. */
const MAX_MEASURED = 8;

/**
 * Timeline-aware text node. Wraps a {@link Konva.Text} and layers on CSS-like
 * fitting (maxWidth/maxHeight/fitText/maxLines, ellipsis + word/letter trim), a
 * built-in typewriter reveal, and per-range highlighter marks. Like the other
 * layout primitives it `extends Konva.Group`, exposing intrinsic text size to
 * the flex engine via {@link _measureForFlex}.
 */
export class Text extends Sized(Konva.Group) implements KMLayoutNode {
  /** The owning composition, or `null` while detached — like `getStage()`. */
  getComposition(): ReturnType<typeof findComposition> {
    return findComposition(this);
  }

  /** The host sequence (nearest ancestor-or-self layer), or `null`. */
  getSequence(): ReturnType<typeof findSequence> {
    return findSequence(this);
  }

  /** The nearest ancestor-or-self `Clip`, or `null`. */
  getClip(): ReturnType<typeof findClip> {
    return findClip(this);
  }

  readonly _kmRole = "leaf" as const;
  private readonly _text: LineText;
  private readonly _hl: Konva.Group;
  private readonly _hlText: GlyphWindows;
  private readonly _fade: GlyphWindows;
  private _cursor: Konva.Rect | null = null;

  private _fullText: string;
  private _fullChars: string[];
  /** char index marking the end of each word (== start of the next), for word-mode reveal. */
  private _wordEnds: number[];
  /** word index each char belongs to, for word-mode timing. */
  private _charWord: number[];

  private _resolvedFontSize: number;
  /** The face from a declarative `font`, or null for a bare `fontFamily`. */
  private _fontRef: FontFaceRef | null;
  /** Characters already requested for a bare `fontFamily` — see {@link _loadFontFamily}. */
  private readonly _requestedChars = new Set<string>();
  private _localFrame = 0;
  private _geo: Geometry | null = null;
  private _inLayout = false;
  /** The box and position {@link _kmPlace} ended with, until the glyphs move or wrap again. */
  private _placed: {
    box: LayoutBox;
    x: number;
    y: number;
    width: unknown;
    height: unknown;
  } | null = null;
  /** The current wrap, or null when it can't be used again. */
  private _wrapped: Wrapped | null = null;
  /** What {@link _wrapped} was made from. */
  private readonly _wrapInputs = new LayoutRecord();
  /** Sizes from {@link _measureForFlex} by the width they were asked for. */
  private readonly _measured = new Map<number, Measured>();
  private readonly _measureInputs = new LayoutRecord();
  /** Moves when the glyphs land somewhere else, so everything drawn over them has to follow. */
  private _glyphVersion = 0;
  /** What the reveal, the highlights and the caret were last built from. */
  private readonly _revealInputs = new LayoutRecord();
  private _hlVersion = -1;
  private _caret: { version: number; idx: number; width: number; x: number; y: number } | null =
    null;
  /** {@link highlightKey} of the highlights last painted, to skip unchanged frames. */
  private _hlKey = "";

  constructor(config: TextConfig) {
    super(pickKonvaConfig(config));

    this._fullText = config.text ?? "";
    this._fullChars = stringToArray(this._fullText);
    const { wordEnds, charWord } = buildWordIndex(this._fullChars);
    this._wordEnds = wordEnds;
    this._charWord = charWord;

    this._hl = new Konva.Group({ listening: false });
    // A declarative `font` overrides fontFamily/fontStyle (weight + style live in
    // Konva's fontStyle string). A bare Font uses its preferred face.
    const fontRef: FontFaceRef | null = config.font
      ? config.font instanceof Font
        ? config.font.face()
        : config.font
      : null;
    this._fontRef = fontRef;
    this._text = new LineText({
      text: this._fullText,
      fontSize: config.fontSize,
      fontFamily: fontRef ? fontRef.family : config.fontFamily,
      fontStyle: fontRef ? konvaFontStyle(fontRef.weight, fontRef.style) : config.fontStyle,
      fill: config.fill,
      align: config.align,
      direction: config.direction ?? "ltr",
      lineHeight: config.lineHeight,
      letterSpacing: config.letterSpacing,
      padding: config.padding,
      wrap: config.wrap ?? "word",
      listening: false,
    });
    this._hlText = new GlyphWindows({ source: this._text });
    this._fade = new GlyphWindows({ source: this._text });
    // Highlights behind, then glyphs (as far as revealed), then colored-run
    // overlay + fade overlay on top.
    super.add(this._hl);
    super.add(this._text);
    super.add(this._hlText as unknown as Konva.Shape);
    super.add(this._fade as unknown as Konva.Shape);

    this.setAttrs({
      flexGrow: config.flexGrow,
      flexShrink: config.flexShrink,
      flexBasis: config.flexBasis,
      alignSelf: config.alignSelf,
      margin: config.margin,
      direction: config.direction,
      maxWidth: config.maxWidth,
      maxHeight: config.maxHeight,
      maxLines: config.maxLines,
      trimBy: config.trimBy ?? "word",
      ellipsis: config.ellipsis,
      fitText: config.fitText,
      typewriter: config.typewriter,
      highlights: config.highlights,
    });

    this._resolvedFontSize = this._text.fontSize();

    // Every Text ticks: a typewriter reveals more each frame, and highlights
    // mutated in place (`hl.progress = …`) repaint on the next tick, so no
    // author ever has to ask for a relayout.
    this.setAttr(TICK_MARK, true);

    this.on("widthChange heightChange", () => {
      if (!this._inLayout) this._layoutText();
    });
    // A replaced array (`setAttr("highlights", [...])`) repaints right away,
    // even outside a frame pass. Glyph geometry is unchanged, so only the
    // marks are rebuilt.
    this.on("highlightsChange", () => {
      if (this._inLayout) return;
      this._layoutHighlights();
      this.getLayer()?.batchDraw();
    });
    this.on("directionChange", () => this._remeasure());
    this._layoutText();

    // The font may not be loaded yet — Konva would have measured with a fallback
    // face. Re-layout + redraw once it lands (same shape as Image's load hook).
    // A declarative `font` reports its own readiness; a bare `fontFamily` string
    // can't, so we probe `document.fonts` for it (browser only, best-effort).
    if (fontRef && !fontRef.isLoaded) {
      fontRef.whenReady().then(() => this._remeasure());
    } else {
      this._loadFontFamily();
    }
  }

  /**
   * Request the files a bare `fontFamily` needs for the current text, and
   * re-measure when they land. Each character is requested at most once, so a
   * counter or a hand-typed reveal doesn't ask again every frame. A late or
   * failed request is harmless: `_remeasure` reads the current text.
   */
  private _loadFontFamily(): void {
    if (this._fontRef || this._fullChars.every((c) => this._requestedChars.has(c))) return;
    const ready = whenFontFamilyReady(
      this._text.fontStyle(),
      this._text.fontSize(),
      this._text.fontFamily(),
      this._fullText,
    );
    if (!ready) return;
    for (const c of this._fullChars) this._requestedChars.add(c);
    const remeasure = () => this._remeasure();
    ready.then(remeasure, remeasure);
  }

  /**
   * The text content: what the constructor or the last {@link setText} set.
   * Always the full string, never the display (an ellipsis-trimmed line or a
   * typewriter mid-reveal); `measure()` lines carry the displayed ranges.
   */
  getText(): string {
    return this._fullText;
  }

  /** Replace the text content. Re-runs fit + clamp + layout. */
  setText(text: string): this {
    this._fullText = text;
    this._fullChars = stringToArray(text);
    const { wordEnds, charWord } = buildWordIndex(this._fullChars);
    this._wordEnds = wordEnds;
    this._charWord = charWord;
    // In a Flex/Block the box is the layout's, which makes a new one next time.
    if (!isKMContainer(this.getParent())) this._releaseHug();
    this._layoutText();
    this._loadFontFamily();
    return this;
  }

  /**
   * Recolor the glyphs after construction. `fill` is not a layout input, so this
   * skips re-measuring and just refreshes the typewriter cursor, which derives
   * from it ({@link _fillColor}), before repainting.
   * Cheap enough to animate per frame. Replaces the transparent-`highlight`
   * tint hack.
   */
  setFill(fill: string): this {
    this._text.fill(fill);
    this._layoutText();
    this.getLayer()?.batchDraw();
    return this;
  }

  /**
   * The size the glyphs actually render at. With `fitText` this is the fitted
   * size, not the configured one, which is what a caller measuring a plate
   * needs to know.
   */
  fontSize(): number {
    return this._resolvedFontSize;
  }

  /**
   * Resize the glyphs after construction. Font size IS a layout input, so this
   * re-runs fit + clamp + layout, unlike {@link setFill}.
   *
   * With `fitText` configured the fit wins outright: the search runs over
   * `[min, max]` and overwrites this size, so read {@link fontSize} for where
   * it landed rather than assuming the requested value took.
   */
  setFontSize(size: number): this {
    this._text.fontSize(size);
    this._remeasure();
    return this;
  }

  /**
   * @internal What `@smoove/core/testing` reads to check this Text: the full
   * and shown text (the shown one is cut when fit, `maxLines` or a fixed box
   * trimmed it), the size it renders at, and its face. `font.loaded` is null
   * when nothing can tell (a bare `fontFamily` off the browser).
   */
  _kmProbeText(): {
    full: string;
    shown: string;
    cut: boolean;
    ellipsis: boolean;
    fontSize: number;
    font: { family: string; weight: string; style: string; loaded: boolean | null };
    fill: string | null;
    gradient: (number | string)[] | null;
  } {
    const shown = this._text.text();
    const cut = shown !== this._fullText;
    const fill = this._text.fill();
    const stops =
      this._text.fillLinearGradientColorStops() ?? this._text.fillRadialGradientColorStops();
    const ref = this._fontRef;
    const font = ref
      ? { family: ref.family, weight: ref.weight, style: ref.style, loaded: ref.isLoaded }
      : {
          family: this._text.fontFamily(),
          weight: /\bbold\b/.test(this._text.fontStyle()) ? "700" : "400",
          style: /\bitalic\b/.test(this._text.fontStyle()) ? "italic" : "normal",
          loaded: fontFamilyLoaded(
            this._text.fontStyle(),
            this._text.fontSize(),
            this._text.fontFamily(),
            this._fullText,
          ),
        };
    return {
      full: this._fullText,
      shown,
      cut,
      ellipsis: cut && shown.endsWith(ELLIPSIS),
      fontSize: this._resolvedFontSize,
      font,
      fill: typeof fill === "string" && fill ? fill : null,
      gradient: stops && stops.length > 0 ? stops : null,
    };
  }

  /**
   * Swap the font face after construction. Accepts a declarative {@link Font}
   * (uses its preferred face) or a specific `font.face(selector)`, mirroring the
   * `font` config. Unlike {@link setFill} the font DOES change metrics, so this
   * re-lays-out now and again once the face finishes loading — the same
   * font-ready hook the constructor installs.
   */
  setFont(font: Font | FontFaceRef): this {
    const fontRef: FontFaceRef = font instanceof Font ? font.face() : font;
    this._fontRef = fontRef;
    this._text.fontFamily(fontRef.family);
    this._text.fontStyle(konvaFontStyle(fontRef.weight, fontRef.style));
    this._remeasure();
    if (!fontRef.isLoaded) fontRef.whenReady().then(() => this._remeasure());
    return this;
  }

  /**
   * Re-lay-out after the glyph metrics changed (a new size, a new face, or a
   * face that just finished loading) and repaint.
   */
  private _remeasure(): void {
    // A face can load without any value we compare changing. This comes first:
    // releasing the width lays out right away.
    this._wrapped = null;
    this._measured.clear();
    this._releaseHug();
    this._layoutText();
    this.getLayer()?.batchDraw();
  }

  /**
   * A hug-width Text pins its box on every layout, and `_relayout` reads a
   * non-zero width as the box to wrap INSIDE. Release it before laying out other
   * glyphs, or they would wrap (or, with `wrap: "none"`, clip) in the box
   * measured for the old ones instead of the box re-hugging them.
   */
  private _releaseHug(): void {
    if (declaredWidth(this) === undefined && this.attrs.maxWidth === undefined) {
      this._kmBoxWidth(0);
    }
  }

  /**
   * As Konva's: the copy shows what this shows now. Its fading and recolored
   * letters come from its own copy of the glyphs, not from this node's.
   */
  override clone(attrs?: Partial<TextConfig>): this {
    const copy = super.clone(attrs) as this;
    const glyphs = this.find((n: Konva.Node) => n instanceof LineText);
    // The copy's constructor made some of its own, which come first.
    const copies = copy.find((n: Konva.Node) => n instanceof LineText).slice(-glyphs.length);
    for (const node of copy.find((n: Konva.Node) => n instanceof GlyphWindows)) {
      const at = glyphs.indexOf(node.attrs.source);
      if (at >= 0) node.setAttr("source", copies[at]);
    }
    return copy;
  }

  // ----- flex integration -------------------------------------------------

  /** @internal — {@link KMLayoutNode}: wrap-aware sizing + intrinsic measure. */
  _kmMeasure(node: FlexilyNode, ctx: MeasureContext): void {
    if (
      declaredWidth(this) === undefined &&
      this.attrs.maxWidth === undefined &&
      ctx.parentIsColumn
    ) {
      node.setWidthPercent(100);
    } else {
      applySize(node, declaredWidth(this), undefined);
    }
    setTextWrapperMeasure(node, this, ctx.parentIsColumn);
  }

  /** @internal — {@link KMLayoutNode}: everything {@link _measureForFlex} and placing read. */
  _kmLayoutInputs(note: (value: unknown) => void): void {
    this._noteWrapInputs(note);
    // The reveal only changes the size when it doesn't reserve its height.
    const tw = this.attrs.typewriter as TypewriterConfig | undefined;
    // Without one, no tick lays the glyphs out to show what it left hidden.
    note(!!tw);
    note(tw && !(tw.reserveHeight ?? true) ? this._revealCount(this._localFrame) : null);
  }

  /** Everything the wrapped lines depend on, except the box and the loaded fonts. */
  private _noteWrapInputs(note: (value: unknown) => void): void {
    const text = this._text;
    note(this._fullText);
    note(text.fontSize());
    note(text.fontFamily());
    note(text.fontStyle());
    note(text.fontVariant());
    note(text.lineHeight());
    note(text.letterSpacing());
    note(text.padding());
    note(text.wrap());
    note(text.attrs.align);
    note(this._resolveDirection());
    const { attrs } = this;
    note(attrs.wrap);
    note(attrs.align);
    note(attrs.maxWidth);
    note(attrs.maxHeight);
    note(attrs.maxLines);
    note(attrs.trimBy);
    note(attrs.ellipsis);
    const fit = attrs.fitText as FitConfig | undefined;
    note(fit?.min);
    note(fit?.max);
    note(fit?.step);
  }

  /** @internal — {@link KMLayoutNode}: write the computed box back + re-layout glyphs. */
  _kmPlace(box: LayoutBox): void {
    this.x(box.left);
    this.y(box.top);
    this._kmBoxWidth(box.width);
    this._kmBoxHeight(box.height);
    this._layoutText();
    // In a column with no width the slot is 0 wide and the text hugs instead.
    const own = this.attrs.width as number;
    if (own > box.width) this.x(box.left + startInSlot(this, box.width, own));
    const { width, height } = this.attrs;
    this._placed = { box: { ...box }, x: this.x(), y: this.y(), width, height };
  }

  /** @internal — {@link KMLayoutNode}: leave the glyphs alone if they are as placed. */
  _kmPlaceAgain(box: LayoutBox): void {
    const at = this._placed;
    if (
      at &&
      sameBox(at.box, box) &&
      at.width === this.attrs.width &&
      at.height === this.attrs.height &&
      this._kmPlace === Text.prototype._kmPlace
    ) {
      this.x(at.x);
      this.y(at.y);
      return;
    }
    this._kmPlace(box);
  }

  /** Measure this node's stage-space bounds — see {@link measureNode}. */
  measure(opts?: MeasureOptions): Measurement {
    return measureNode(this, opts);
  }

  /** @internal — {@link KMLayoutNode}: per-rendered-line geometry for `measure()`. */
  _kmMeasureLines(): LocalMeasuredLine[] {
    this._syncDirection();
    const geo = this._geo;
    if (!geo) return [];
    const blOff = baselineOffset(this._text, geo.lineH);
    return geo.ranges.map((r, li) => {
      const x = geo.pad + this._lineOffset(geo, r);
      const y = geo.pad + li * geo.lineH;
      const rect = { left: x, top: y, width: r.width, height: geo.lineH };
      const baseline = y + blOff;
      const ink = this._lineInk(geo, li);
      return {
        rect,
        ink: ink
          ? {
              left: x - ink.left,
              top: baseline - ink.ascent,
              width: ink.left + ink.right,
              height: ink.ascent + ink.descent,
            }
          : { ...rect },
        baseline,
        range: { start: r.start, end: r.end },
      };
    });
  }

  /** Glyph ink of line `li`, relative to its left edge and baseline. */
  private _lineInk(geo: Geometry, li: number): LineInk | null {
    const line = geo.bidi?.lines[li];
    if (!line) {
      const r = geo.ranges[li];
      return r ? measureLineInk(this._text, geo.chars.slice(r.start, r.end).join("")) : null;
    }
    const inks = line.pieces.flatMap((p) => {
      const ink = measureLineInk(this._text, p.text, p.rtl);
      return ink ? [{ ...ink, left: ink.left - p.textX, right: ink.right + p.textX }] : [];
    });
    if (inks.length === 0) return null;
    const most = (side: keyof LineInk): number =>
      inks.reduce((max, ink) => Math.max(max, ink[side]), Number.NEGATIVE_INFINITY);
    return {
      left: most("left"),
      right: most("right"),
      ascent: most("ascent"),
      descent: most("descent"),
    };
  }

  /** The direction to lay out in: its own, else the nearest container's. */
  private _resolveDirection(): TextDirection {
    return resolveDirection(this);
  }

  /**
   * Catch up with a container whose direction changed. A Text placed by a layout
   * is laid out again anyway, but one behind a plain `Group` isn't.
   */
  private _syncDirection(): void {
    if (this._text.direction() !== this._resolveDirection()) this._remeasure();
  }

  /**
   * @internal Intrinsic size for the flex engine. Lays out the FULL text at the
   * given available width (honoring fitText / maxWidth / maxHeight / maxLines).
   * Height is the full text height when reserving, else the height of just the
   * lines revealed so far — so a `reserveHeight: false` typewriter grows the box
   * one line at a time and pushes siblings down.
   */
  _measureForFlex(avail: number): { width: number; height: number } {
    this._text.direction(this._resolveDirection());
    const boxW = this._boxWidth(Number.isFinite(avail) && avail > 0 ? avail : BIG);
    const boxH = this._boxHeight();
    const tw = this.attrs.typewriter as TypewriterConfig | undefined;
    const reserve = tw ? (tw.reserveHeight ?? true) : true;

    const stale = this._measureInputs.update(({ note }) => {
      note(fontVersion());
      note(boxH);
      this._noteWrapInputs(note);
    });
    if (stale) this._measured.clear();
    let m = this._measured.get(boxW);
    if (!m || (!reserve && !m.geo)) {
      m = this._measureFull(boxW, boxH, !reserve);
      if (this._measured.size >= MAX_MEASURED) this._measured.clear();
      this._measured.set(boxW, m);
    }
    if (reserve || !m.geo) return { width: m.width, height: m.height };
    return { width: m.width, height: this._revealedHeight(m.geo) };
  }

  /** The size of the full text in a box, leaving the glyphs as they were laid out. */
  private _measureFull(boxW: number, boxH: number, withLines: boolean): Measured {
    const text = this._text;
    const was = { text: text.text(), width: text.attrs.width, fontSize: text.fontSize() };
    const resolved = this._resolvedFontSize;
    try {
      text.text(this._fullText);
      this._applyFit(boxW, boxH);
      this._clamp(boxW, boxH);
      const m = this._measure(boxW);
      const width = Math.min(m.longest + (text.padding() ?? 0) * 2, boxW);
      if (!withLines) return { width, height: m.height, geo: null };
      text.width(boxW === BIG ? width : boxW);
      return { width, height: m.height, geo: this._buildGeometry() };
    } finally {
      text.setAttrs(was);
      this._resolvedFontSize = resolved;
      text._setTextData();
    }
  }

  /** The height of the lines the reveal has reached. */
  private _revealedHeight(geo: Geometry): number {
    return this._visibleLines(geo, this._revealCount(this._localFrame)) * geo.lineH + geo.pad * 2;
  }

  /** @internal Re-layout glyphs, highlights, cursor and fade for the current frame. */
  _layoutText(): void {
    if (this._inLayout) return;
    this._inLayout = true;
    try {
      this._relayout();
    } finally {
      this._inLayout = false;
    }
  }

  private _relayout(): void {
    this._text.direction(this._resolveDirection());
    // The laid-out box, read raw: a flushing `width()` here would start a
    // layout from inside one.
    const current = (this.attrs.width as number | undefined) ?? 0;
    const wrapped = this._wrap(this._boxWidth(current > 0 ? current : BIG), this._boxHeight());
    const { geo, natural, width: finalW } = wrapped;
    let x = 0;
    // `maxWidth` is where the text wraps, not how wide a layout made its box,
    // which can even be 0. Move the text to line it up there. Wrapping it at the
    // box's width instead would break Arabic words: cut short, one can get wider.
    const slotted = Number.isFinite(this.attrs.width) && isKMContainer(this.getParent());
    if (slotted && declaredWidth(this) === undefined && this.attrs.maxWidth !== undefined) {
      const area = Math.min(finalW, Math.max(current, natural));
      // The glyphs' own align: one set on this node later never reaches them.
      const align = this._text.resolvedAlign();
      x = startInSlot(this, current, area) + alignOffset(align, area, finalW, this._isRtl());
    }
    if (this._geo !== geo || this._text.x() !== x) {
      this._geo = geo;
      this._text.position({ x, y: 0 });
      this._glyphVersion += 1;
      this._placed = null;
    }

    const reveal = this._revealCount(this._localFrame);
    const tw = this.attrs.typewriter as TypewriterConfig | undefined;
    const reserve = tw ? (tw.reserveHeight ?? true) : true;

    if (declaredWidth(this) === undefined && this.attrs.maxWidth === undefined) {
      this._kmBoxWidth(finalW);
    }
    // When not reserving, the box grows one whole line at a time (never mid-word).
    if (declaredHeight(this) === undefined) {
      this._kmBoxHeight(reserve ? wrapped.height : this._revealedHeight(geo));
    }

    this._syncHighlights();
    this._layoutReveal(reveal);
    this._layoutCursor(reveal);
  }

  /**
   * The full text wrapped in its box. Line breaks don't depend on the frame: a
   * typewriter only hides what it hasn't reached, so a word never re-wraps to a
   * new line as its later letters are typed. So this only runs again when a
   * value it read has changed.
   */
  private _wrap(boxW: number, boxH: number): Wrapped {
    const read = ({ note }: LayoutRecord): void => {
      note(fontVersion());
      note(boxH);
      this._noteWrapInputs(note);
    };
    const last = this._wrapInputs.update(read) ? null : this._wrapped;
    // A text that hugged has its own width as its box on the next layout.
    if (last && (last.boxW === boxW || (last.boxW === BIG && last.width === boxW))) return last;
    // Until this comes through: an error on the way must not leave a half-made one.
    this._wrapped = null;

    this._text.text(this._fullText);
    this._applyFit(boxW, boxH);
    this._clamp(boxW, boxH);
    const m = this._measure(boxW);
    const natural = m.longest + (this._text.padding() ?? 0) * 2;
    const width = boxW === BIG ? natural : boxW;
    this._text.width(width);
    const wrapped = { geo: this._buildGeometry(), boxW, width, natural, height: m.height };
    // `fitText` writes the font size, which is an input too.
    this._wrapInputs.update(read);
    this._wrapped = wrapped;
    return wrapped;
  }

  /** Number of wrapped lines that contain at least one revealed char. */
  private _visibleLines(geo: Geometry, reveal: number): number {
    let vis = 0;
    geo.ranges.forEach((r, li) => {
      if (r.start < reveal) vis = li + 1;
    });
    return Math.max(1, vis);
  }

  /** Show the glyphs of the char range [0, end), or all of them for null. */
  private _setReveal(geo: Geometry | null, end: number | null): void {
    if (!geo || end === null) {
      this._text.showOnly(null);
      return;
    }
    const hidden = geo.ranges.findIndex((r) => r.end > end);
    const lines = hidden < 0 ? geo.ranges.length : hidden;
    const next = geo.ranges[lines];
    const part = next ? this._glyphRects(geo, next.start, end) : [];
    const { x, y } = this._text.position();
    this._text.showOnly({ lines, part: part.map((r) => ({ ...r, x: r.x - x, y: r.y - y })) });
  }

  /**
   * The strips that show the letters [lo, hi), which must be on one line. Letters
   * reach out of the line height, and out of both ends of the line, so the strips
   * do too: draw only that line through them, or the lines around it show as well.
   * Letters also reach into the space beside them, so words meet in its middle.
   */
  private _glyphRects(geo: Geometry, lo: number, hi: number): GlyphWindow["rects"] {
    let before = lo;
    let after = hi;
    while (isSpace(geo.chars[before - 1])) before--;
    while (after > lo && isSpace(geo.chars[after - 1])) after--;
    const segments = this._segmentRects(geo, lo, hi);
    const li = segments[0]?.li ?? 0;
    const line = geo.ranges[li];
    if (!line || after === lo) return [];

    const lineStart = geo.pad + this._lineOffset(geo, line);
    const gapBefore = this._segmentRects(geo, Math.max(before, line.start), lo);
    const gapAfter = this._segmentRects(geo, after, hi);
    const reach = this._text.fontSize() * 2;
    const near = (a: number, b: number): boolean => Math.abs(a - b) < 0.5;
    return segments.map((s) => {
      const end = s.x + s.w;
      let left = s.x;
      let right = end;
      for (const gap of gapBefore) {
        if (near(gap.x + gap.w, s.x)) left -= gap.w / 2;
        else if (near(gap.x, end)) right += gap.w / 2;
      }
      for (const gap of gapAfter) {
        if (near(gap.x + gap.w, end)) right -= gap.w / 2;
        else if (near(gap.x, s.x)) left += gap.w / 2;
      }
      if (near(left, lineStart)) left -= reach;
      if (near(right, lineStart + line.width)) right += reach;
      const y = geo.pad + li * geo.lineH - reach;
      return { x: left, y, width: right - left, height: geo.lineH + reach * 2 };
    });
  }

  // ----- typewriter -------------------------------------------------------

  /** @internal Called by Sequence each frame. */
  _kmTick(localFrame: number): void {
    this._localFrame = localFrame;
    this._syncDirection();
    if (this.attrs.typewriter) {
      this._layoutText();
      return;
    }
    this._syncHighlights();
  }

  /** @internal Called by Sequence when the sequence leaves range. */
  _kmDeactivate(): void {
    // No teardown needed — reveal is a pure function of the frame, so the next
    // activation re-derives state. Reset to frame 0 for a clean replay.
    this._localFrame = 0;
  }

  /** How many chars are revealed at `frame` (full length when no typewriter). */
  private _revealCount(frame: number): number {
    const tw = this.attrs.typewriter as TypewriterConfig | undefined;
    if (!tw) return this._fullChars.length;
    // Reveal starts at `startFrame` (lets one Sequence stagger many typewriters).
    const f = frame - (tw.startFrame ?? 0);
    if (f < 0) return 0;
    const word = tw.mode === "word";
    const unitCount = word ? this._wordEnds.length : this._fullChars.length;
    if (unitCount === 0) return 0;
    let units: number;
    if (tw.durationInFrames && tw.durationInFrames > 0) {
      const p = clamp(f / tw.durationInFrames, 0, 1);
      units = Math.round(p * unitCount);
    } else {
      const perStep = tw.step ?? 1;
      units = Math.floor((f + 1) * perStep);
    }
    units = clamp(units, 0, unitCount);
    if (!word) return units;
    return units <= 0 ? 0 : (this._wordEnds[units - 1] ?? this._fullChars.length);
  }

  /** Frame at which the unit owning char `k` first appears (for fade ramps). */
  private _unitRevealFrame(k: number): number {
    const tw = this.attrs.typewriter as TypewriterConfig;
    const word = tw.mode === "word";
    const unitIndex = word ? (this._charWord[k] ?? 0) : k;
    const unitCount = word ? this._wordEnds.length : this._fullChars.length;
    const start = tw.startFrame ?? 0;
    if (tw.durationInFrames && tw.durationInFrames > 0) {
      // The frame where `_revealCount` rounds up to it.
      return start + ((unitIndex + 0.5) / Math.max(1, unitCount)) * tw.durationInFrames;
    }
    const perStep = tw.step ?? 1;
    return start + (unitIndex + 1) / perStep - 1;
  }

  // ----- fitting / clamping ----------------------------------------------

  private _boxWidth(fallback: number): number {
    const explicit = parseSize(declaredWidth(this));
    if (explicit?.kind === "px") return explicit.value;
    const maxW = this.attrs.maxWidth as number | undefined;
    if (typeof maxW === "number") return maxW;
    return fallback;
  }

  private _boxHeight(): number {
    const explicit = parseSize(declaredHeight(this));
    if (explicit?.kind === "px") return explicit.value;
    const maxH = this.attrs.maxHeight as number | undefined;
    if (typeof maxH === "number") return maxH;
    return BIG;
  }

  /** Binary-search the largest font size in [min,max] for which the FULL text fits. */
  private _applyFit(boxW: number, boxH: number): void {
    const fit = this.attrs.fitText as FitConfig | undefined;
    if (!fit) {
      this._resolvedFontSize = this._text.fontSize();
      return;
    }
    const saved = this._text.text();
    this._text.text(this._fullText);
    const lineHeight = this._text.lineHeight();
    const pad = this._text.padding() ?? 0;
    const maxLines = this.attrs.maxLines as number | undefined;
    const step = fit.step ?? 0.5;
    const noWrap = (this.attrs.wrap ?? this._text.wrap()) === "none";

    const fits = (fs: number): boolean => {
      this._text.fontSize(fs);
      // For wrap:"none" measure the NATURAL line width (unconstrained) — measuring
      // at boxW makes Konva truncate the line, hiding the overflow from the search.
      const m = this._measure(noWrap || boxW === BIG ? BIG : boxW);
      // Use the SAME floor-based line capacity as _clamp so a font that just
      // fits here can't later be trimmed (which would add an unwanted ellipsis).
      const lineH = fs * lineHeight;
      const cap = boxH === BIG ? Number.POSITIVE_INFINITY : Math.floor((boxH - pad * 2) / lineH);
      const limit = Math.min(maxLines ?? Number.POSITIVE_INFINITY, cap);
      const widthOK = boxW === BIG || m.longest <= boxW + 0.5;
      return widthOK && m.lines <= limit;
    };

    let lo = fit.min;
    let hi = fit.max;
    if (!fits(lo)) {
      // Even the smallest size overflows — use it and let clamp trim+ellipsis.
      this._resolvedFontSize = lo;
      this._text.fontSize(lo);
      this._text.text(saved);
      return;
    }
    while (hi - lo > step) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) lo = mid;
      else hi = mid;
    }
    this._resolvedFontSize = lo;
    this._text.fontSize(lo);
    this._text.text(saved);
  }

  /** Trim the visible text + add an ellipsis to satisfy wrap:none / maxLines / maxHeight. */
  private _clamp(boxW: number, boxH: number): void {
    const wrap = (this.attrs.wrap as string) ?? this._text.wrap();
    const ellipsis = this.attrs.ellipsis as boolean | undefined;
    const wantEllipsis = ellipsis !== false;
    const chars = stringToArray(this._text.text());
    const pad = this._text.padding() ?? 0;
    const trimBy = (this.attrs.trimBy as "word" | "letter") ?? "word";

    // wrap:"none" + a finite width → single line, trim to width.
    if (wrap === "none" && boxW !== BIG) {
      // Fits as-is? (don't reserve ellipsis room here, or a fitted line gets cut.)
      if (this._charWidth(chars.join("")) <= boxW - pad * 2) return;
      const target = boxW - pad * 2 - (wantEllipsis ? this._charWidth(ELLIPSIS) : 0);
      const k = this._largest(
        chars.length,
        (n) => this._charWidth(chars.slice(0, n).join("")) <= target,
      );
      const cut = trimBy === "word" ? snapToWord(chars, k) : k;
      this._text.text(
        chars.slice(0, cut).join("").replace(/\s+$/, "") + (wantEllipsis ? ELLIPSIS : ""),
      );
      return;
    }

    // Otherwise figure out the max number of lines allowed by maxLines + maxHeight.
    const lineH = this._resolvedFontSize * this._text.lineHeight();
    let maxLines = (this.attrs.maxLines as number | undefined) ?? Number.POSITIVE_INFINITY;
    if (boxH !== BIG) {
      const fitLines = Math.floor((boxH - pad * 2) / lineH);
      maxLines = Math.min(maxLines, Math.max(0, fitLines));
    }
    if (!Number.isFinite(maxLines)) return;

    if (this._measure(boxW === BIG ? BIG : boxW).lines <= maxLines) return;

    // Binary-search the longest char prefix that wraps into <= maxLines lines
    // (with room for the ellipsis), then optionally snap back to a word boundary.
    const fitsLines = (n: number): boolean => {
      this._text.text(chars.slice(0, n).join("") + (wantEllipsis ? ELLIPSIS : ""));
      return this._measure(boxW === BIG ? BIG : boxW).lines <= maxLines;
    };
    const k = this._largest(chars.length, fitsLines);
    const cut = trimBy === "word" ? snapToWord(chars, k) : k;
    this._text.text(
      chars.slice(0, cut).join("").replace(/\s+$/, "") + (wantEllipsis ? ELLIPSIS : ""),
    );
  }

  /** Largest n in [0,max] satisfying the monotone predicate. */
  private _largest(max: number, ok: (n: number) => boolean): number {
    let lo = 0;
    let hi = max;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (ok(mid)) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }

  // ----- measurement / geometry ------------------------------------------

  private _charWidth(s: string): number {
    if (!s) return 0;
    // Use measureSize (which sets the canvas font itself) rather than the
    // internal _getTextWidth, which relies on a SHARED dummy context whose font
    // is left at whatever the last-measured Konva.Text set. A frame that wraps
    // nothing measures here long after another node changed that font.
    // Add letterSpacing the same way _getTextWidth does.
    const ls = this._text.letterSpacing() || 0;
    return this._text.measureSize(s).width + (ls ? ls * this._text.spacedCount(s) : 0);
  }

  /** Run Konva's wrapping for the current text at `boxW`, returning line metrics. */
  private _measure(boxW: number): { lines: number; longest: number; height: number } {
    const prev = this._text.attrs.width;
    this._text.width(boxW);
    this._text._setTextData();
    const arr = this._text.textArr;
    const lines = arr.length || 1;
    const longest = arr.reduce((mx, l) => Math.max(mx, l.width), 0);
    const lineH = this._text.fontSize() * this._text.lineHeight();
    const pad = this._text.padding() ?? 0;
    this._text.setAttr("width", prev);
    return { lines, longest, height: lines * lineH + pad * 2 };
  }

  /** Where the displayed text landed, for every overlay to read. */
  private _buildGeometry(): Geometry {
    this._text._setTextData();
    const bidi = this._text.bidiLayout();
    const { chars, ranges } = mapLines(this._text.text(), this._text.textArr);
    const pad = this._text.padding() ?? 0;
    return {
      chars,
      ranges: bidi ? ranges.map((r, i) => ({ ...r, width: bidi.lines[i]?.width ?? 0 })) : ranges,
      lineH: this._text.fontSize() * this._text.lineHeight(),
      pad,
      textAreaW: this._text.width() - pad * 2,
      align: (this.attrs.align as TextAlign) ?? this._text.resolvedAlign(),
      bidi,
    };
  }

  /** Left offset of a line, less the padding (matches how it is drawn). */
  private _lineOffset(geo: Geometry, line: LineRange): number {
    return this._text.x() + alignOffset(geo.align, geo.textAreaW, line.width, this._isRtl());
  }

  private _isRtl(): boolean {
    return this._text.baseDirection() === "rtl";
  }

  /**
   * Per-line rectangles covering the global char range [lo,hi), left to right.
   * A line gives several when the range is not contiguous on screen; the start
   * and end of the range then belong to the outermost ones.
   */
  private _segmentRects(geo: Geometry, lo: number, hi: number): Segment[] {
    const out: Segment[] = [];
    geo.ranges.forEach((r, li) => {
      const segLo = Math.max(lo, r.start);
      const segHi = Math.min(hi, r.end);
      if (segHi <= segLo) return;
      const base = geo.pad + this._lineOffset(geo, r);
      const line = geo.bidi?.lines[li];
      if (geo.bidi && line) {
        const spans = coveredSpans(geo.bidi, line, segLo, segHi);
        const first = line.rtl ? spans.length - 1 : 0;
        const last = line.rtl ? 0 : spans.length - 1;
        spans.forEach((s, i) => {
          out.push({
            x: base + s.x,
            w: s.w,
            li,
            isStart: segLo === lo && i === first,
            isEnd: segHi === hi && i === last,
          });
        });
        return;
      }
      // Both ends from the start of the line: measured alone, the range misses the
      // kerning with the letter before it and reaches into the one after.
      const from = this._charWidth(geo.chars.slice(r.start, segLo).join(""));
      const to = this._charWidth(geo.chars.slice(r.start, segHi).join(""));
      out.push({
        x: base + from,
        w: Math.max(0, to - from),
        li,
        isStart: segLo === lo,
        isEnd: segHi === hi,
      });
    });
    return out;
  }

  // ----- highlights -------------------------------------------------------

  /** Rebuild the marks if an updater changed a highlight, or the glyphs moved. */
  private _syncHighlights(): void {
    const highlights = this.attrs.highlights as HighlightConfig[] | undefined;
    if (this._hlVersion === this._glyphVersion && highlightKey(highlights) === this._hlKey) return;
    this._layoutHighlights();
  }

  private _layoutHighlights(): void {
    this._hl.destroyChildren();
    const geo = this._geo;
    const highlights = this.attrs.highlights as HighlightConfig[] | undefined;
    this._hlKey = highlightKey(highlights);
    this._hlVersion = this._glyphVersion;
    const colored: GlyphWindow[] = [];
    for (const h of (geo && highlights) || []) {
      const window = geo && this._layoutHighlight(geo, h);
      if (window) colored.push(window);
    }
    this._hlText.showWindows(colored);
  }

  /** Add the marks of one highlight. Returns the text to recolor, if it asks for that. */
  private _layoutHighlight(geo: Geometry, h: HighlightConfig): GlyphWindow | null {
    const progress = clamp(h.progress ?? 1, 0, 1);
    const hi = h.start + Math.round(Math.max(0, h.end - h.start));
    if (!(progress > 0) || hi <= h.start) return null;

    const rtl = this._isRtl();
    const fromRight = rtl || readsRtl(geo.chars, h.start, hi);
    const markH =
      h.height === "line" || h.height == null ? geo.lineH : Math.min(h.height, geo.lineH);
    const marks = this._segmentRects(geo, h.start, hi).map((s) => {
      const padStart = s.isStart ? (h.paddingStart ?? 0) : 0;
      const padEnd = s.isEnd ? (h.paddingEnd ?? 0) : 0;
      return { ...s, x: s.x - (rtl ? padEnd : padStart), w: s.w + padStart + padEnd, padStart };
    });

    const colored: GlyphWindow["rects"] = [];
    const widths = sweepWidths(marks, progress, fromRight);
    marks.forEach((m, i) => {
      const w = widths[i] ?? 0;
      if (w <= 0) return;
      const x = fromRight ? m.x + m.w - w : m.x;
      // Clamp radii so a large value (e.g. for a pill) renders cleanly rather
      // than overshooting the mark's height/width.
      const maxR = Math.min(markH / 2, w / 2);
      const start = m.isStart ? (h.cornerRadiusStart ?? 0) : 0;
      const end = m.isEnd ? (h.cornerRadiusEnd ?? 0) : 0;
      let [left, right] = rtl ? [end, start] : [start, end];
      if (w < m.w) {
        // The moving edge is rounded like the end of the run. At a line break,
        // where the finished mark is square, that fades out on the way there.
        const moving = (fromRight && !rtl ? h.cornerRadiusStart : h.cornerRadiusEnd) ?? 0;
        if (fromRight) left ||= Math.min(moving, m.w - w);
        else right ||= Math.min(moving, m.w - w);
      }
      left = Math.min(left, maxR);
      right = Math.min(right, maxR);
      this._hl.add(
        new KonvaRect({
          x,
          y: geo.pad + m.li * geo.lineH + (geo.lineH - markH) / 2,
          width: w,
          height: markH,
          fill: h.background,
          cornerRadius: [left, right, right, left],
          listening: false,
        }),
      );
      // The color override stops at the first letter, not at the padding before
      // it, where the end of the letter before may be.
      const from = Math.max(x, rtl ? m.x : m.x + m.padStart);
      const to = Math.min(x + w, rtl ? m.x + m.w - m.padStart : m.x + m.w);
      if (to > from) colored.push(strip(geo, m.li, from, to - from));
    });
    if (!h.color || colored.length === 0) return null;
    return { rects: colored, ...this._linesUnder(geo, colored), opacity: 1, fill: h.color };
  }

  private _fillColor(): string {
    const f = this._text.fill();
    return typeof f === "string" && f ? f : "#000";
  }

  /** The lines whose ink can reach `rects`: with a tight line height, neighbors overlap. */
  private _linesUnder(geo: Geometry, rects: GlyphWindow["rects"]): { from: number; to: number } {
    geo.spill ??= this._inkSpill(geo);
    let first = Number.POSITIVE_INFINITY;
    let last = 0;
    for (const r of rects) {
      const li = Math.round((r.y - geo.pad) / geo.lineH);
      first = Math.min(first, li);
      last = Math.max(last, li);
    }
    return {
      from: Math.max(0, first - geo.spill),
      to: Math.min(geo.ranges.length, last + 1 + geo.spill),
    };
  }

  /** How many lines up or down the ink of any line reaches out of its own. */
  private _inkSpill(geo: Geometry): number {
    const baseline = baselineOffset(this._text, geo.lineH);
    let spill = 0;
    geo.ranges.forEach((r, li) => {
      if (r.end <= r.start) return;
      const ink = this._lineInk(geo, li);
      // A pixel more, for the soft edge around the ink.
      const out = ink ? Math.max(ink.ascent - baseline, baseline + ink.descent - geo.lineH) + 1 : 0;
      const lines = ink ? Math.ceil(out / geo.lineH) : geo.ranges.length;
      spill = Math.max(spill, Number.isFinite(lines) ? lines : geo.ranges.length);
    });
    return spill;
  }

  // ----- typewriter reveal + fade ----------------------------------------

  /**
   * Reveal `[0, reveal)` without wrapping again. With fade on, the solid text
   * stops at `commit` and the `[commit, reveal)` window is drawn from the same
   * lines, each unit at its own opacity.
   */
  private _layoutReveal(reveal: number): void {
    const geo = this._geo;
    const tw = this.attrs.typewriter as TypewriterConfig | undefined;
    const typing = geo !== null && !!tw;
    const fade = tw?.fade;
    const fadeDur = (typeof fade === "object" ? fade.durationInFrames : undefined) ?? 4;
    // commit = chars whose fade has fully completed → drawn solid.
    const commit = typing && fade ? this._revealCount(this._localFrame - fadeDur) : reveal;
    const moved = this._revealInputs.update(({ note }) => {
      note(this._glyphVersion);
      note(typing);
      note(commit);
    });
    // Not a typewriter: show the whole text.
    if (moved) this._setReveal(geo, typing ? commit : null);
    const easing = typeof fade === "object" ? fade.easing : undefined;
    this._fade.showWindows(typing ? this._fadeWindows(geo, commit, reveal, fadeDur, easing) : []);
  }

  /** The chars `[lo, hi)` still fading in, a window per line for each run of equal opacity. */
  private _fadeWindows(
    geo: Geometry,
    lo: number,
    hi: number,
    fadeDur: number,
    easing: ((t: number) => number) | undefined,
  ): GlyphWindow[] {
    const windows: GlyphWindow[] = [];
    const last = Math.min(hi, geo.chars.length);
    let k = lo;
    while (k < last) {
      const appears = this._unitRevealFrame(k);
      let end = k + 1;
      while (end < last && this._unitRevealFrame(end) === appears) end++;
      let opacity = clamp((this._localFrame - appears) / fadeDur, 0, 1);
      if (easing) opacity = Math.min(1, easing(opacity));
      if (opacity > 0) {
        geo.ranges.forEach((r, li) => {
          const from = Math.max(k, r.start);
          const to = Math.min(end, r.end);
          const rects = from < to ? this._glyphRects(geo, from, to) : [];
          if (rects.length > 0) windows.push({ rects, from: li, to: li + 1, opacity });
        });
      }
      k = end;
    }
    return windows;
  }

  // ----- cursor -----------------------------------------------------------

  private _layoutCursor(reveal: number): void {
    const geo = this._geo;
    const tw = this.attrs.typewriter as TypewriterConfig | undefined;
    const cursor = tw?.cursor;
    if (!geo || !cursor) {
      this._cursor?.visible(false);
      return;
    }
    const opts = typeof cursor === "object" ? cursor : {};
    // Optionally drop the caret once the whole message has been revealed (e.g. a
    // finished chat bubble shouldn't keep a blinking caret).
    const notStarted = reveal <= 0 && this._localFrame < (tw.startFrame ?? 0);
    if ((opts.hideWhenDone && reveal >= this._fullChars.length) || notStarted) {
      this._cursor?.visible(false);
      return;
    }
    if (!this._cursor) {
      this._cursor = new KonvaRect({ listening: false });
      super.add(this._cursor);
    }
    const width = opts.width ?? 2;
    let caret = this._caret;
    if (
      !caret ||
      caret.version !== this._glyphVersion ||
      caret.idx !== reveal ||
      caret.width !== width
    ) {
      const pos = this._caretPos(geo, reveal, width);
      caret = { version: this._glyphVersion, idx: reveal, width, ...pos };
      this._caret = caret;
    }
    const { x, y } = caret;
    this._cursor.setAttrs({
      x,
      y,
      width,
      height: geo.lineH,
      fill: opts.color ?? this._fillColor(),
    });
    const blink = opts.blink ?? true;
    if (blink) {
      const period = opts.blinkPeriodInFrames ?? 16;
      this._cursor.visible(Math.floor(this._localFrame / period) % 2 === 0);
    } else {
      this._cursor.visible(true);
    }
  }

  /** Top-left of a caret `width` wide sitting just after char `idx`. */
  private _caretPos(geo: Geometry, idx: number, width: number): { x: number; y: number } {
    let r: LineRange | undefined;
    let li = 0;
    for (let i = 0; i < geo.ranges.length; i++) {
      const cur = geo.ranges[i];
      if (cur && cur.start <= idx) {
        r = cur;
        li = i;
      }
    }
    if (!r) return { x: this._text.x() + geo.pad, y: geo.pad };
    const localEnd = Math.min(idx, r.end);
    const base = geo.pad + this._lineOffset(geo, r);
    const y = geo.pad + li * geo.lineH;
    const line = geo.bidi?.lines[li];
    if (geo.bidi && line) {
      const caret = caretEdge(geo.bidi, line, localEnd);
      // After a right-to-left letter the caret stands on the letter's left.
      return { x: base + caret.x - (caret.rtl ? width : 0), y };
    }
    return { x: base + this._charWidth(geo.chars.slice(r.start, localEnd).join("")), y };
  }
}

function isSpace(char: string | undefined): boolean {
  return char === " " || char === "\t";
}

/** Line `li` from `x`, `width` wide and as high as the line. */
function strip(geo: Geometry, li: number, x: number, width: number): GlyphWindow["rects"][number] {
  return { x, y: geo.pad + li * geo.lineH, width, height: geo.lineH };
}

/**
 * How much of each mark shows once a sweep has covered `progress` of their
 * total width: line by line, and across each line from one side.
 */
function sweepWidths(marks: Segment[], progress: number, fromRight: boolean): number[] {
  const widths = marks.map((m) => m.w);
  if (progress >= 1) return widths;
  let left = progress * widths.reduce((sum, w) => sum + w, 0);
  // Marks of one line come left to right.
  const order = marks.map((_, i) => i);
  if (fromRight) order.sort((a, b) => (marks[a]?.li ?? 0) - (marks[b]?.li ?? 0) || b - a);
  for (const i of order) {
    widths[i] = Math.min(widths[i] ?? 0, left);
    left -= widths[i] ?? 0;
  }
  return widths;
}

/**
 * Everything a highlight paints from, as one string: two equal keys paint the
 * same marks. Cheap enough to build every frame for a handful of highlights.
 */
function highlightKey(highlights: readonly HighlightConfig[] | undefined): string {
  if (!highlights || highlights.length === 0) return "";
  let key = "";
  for (const h of highlights) {
    key += `${h.start},${h.end},${h.progress ?? 1},${h.background},${h.color ?? ""},${h.paddingStart ?? 0},${h.paddingEnd ?? 0},${h.height ?? ""},${h.cornerRadiusStart ?? 0},${h.cornerRadiusEnd ?? 0}|`;
  }
  return key;
}
