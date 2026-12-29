import {
  ALIGN_AUTO,
  ALIGN_CENTER,
  ALIGN_FLEX_END,
  ALIGN_FLEX_START,
  ALIGN_STRETCH,
  EDGE_BOTTOM,
  EDGE_LEFT,
  EDGE_RIGHT,
  EDGE_TOP,
  FLEX_DIRECTION_COLUMN,
  FLEX_DIRECTION_COLUMN_REVERSE,
  FLEX_DIRECTION_ROW,
  FLEX_DIRECTION_ROW_REVERSE,
  Node as FlexilyNode,
  GUTTER_ALL,
  GUTTER_COLUMN,
  GUTTER_ROW,
  JUSTIFY_CENTER,
  JUSTIFY_FLEX_END,
  JUSTIFY_FLEX_START,
  JUSTIFY_SPACE_AROUND,
  JUSTIFY_SPACE_BETWEEN,
  JUSTIFY_SPACE_EVENLY,
} from "flexily/classic";
import type Konva from "konva";
import type {
  Align,
  AlignSelf,
  EdgeValue,
  FlexChildProps,
  FlexDirection,
  FlexProps,
  Justify,
  SizeValue,
} from "./types.js";

export type Edges = [number, number, number, number];

export function normalizeEdges(v: EdgeValue | undefined): Edges | null {
  if (v === undefined) return null;
  if (typeof v === "number") return [v, v, v, v];
  if (Array.isArray(v)) {
    if (v.length === 2) return [v[0], v[1], v[0], v[1]];
    if (v.length === 4) return [v[0], v[1], v[2], v[3]];
  } else {
    return [v.top ?? 0, v.right ?? 0, v.bottom ?? 0, v.left ?? 0];
  }
  return null;
}

/**
 * Edges as flexily gets them. A right-to-left container is laid out as its
 * mirror image, so its left and right edges trade places going in.
 */
export function flowEdges(v: EdgeValue | undefined, rtl: boolean): Edges | null {
  const edges = normalizeEdges(v);
  return edges && rtl ? [edges[0], edges[3], edges[2], edges[1]] : edges;
}

export function parseSize(
  v: SizeValue | undefined,
): { kind: "px"; value: number } | { kind: "pct"; value: number } | null {
  if (v === undefined) return null;
  if (typeof v === "number") return { kind: "px", value: v };
  const m = /^(-?\d+(?:\.\d+)?)%$/.exec(v);
  if (m) return { kind: "pct", value: Number.parseFloat(m[1] ?? "0") };
  return null;
}

function flexDirection(v: FlexDirection): number {
  switch (v) {
    case "row":
      return FLEX_DIRECTION_ROW;
    case "column":
      return FLEX_DIRECTION_COLUMN;
    case "row-reverse":
      return FLEX_DIRECTION_ROW_REVERSE;
    case "column-reverse":
      return FLEX_DIRECTION_COLUMN_REVERSE;
  }
}

function justifyContent(v: Justify): number {
  switch (v) {
    case "flex-start":
      return JUSTIFY_FLEX_START;
    case "center":
      return JUSTIFY_CENTER;
    case "flex-end":
      return JUSTIFY_FLEX_END;
    case "space-between":
      return JUSTIFY_SPACE_BETWEEN;
    case "space-around":
      return JUSTIFY_SPACE_AROUND;
    case "space-evenly":
      return JUSTIFY_SPACE_EVENLY;
  }
}

function alignItems(v: Align): number {
  switch (v) {
    case "flex-start":
      return ALIGN_FLEX_START;
    case "center":
      return ALIGN_CENTER;
    case "flex-end":
      return ALIGN_FLEX_END;
    case "stretch":
      return ALIGN_STRETCH;
  }
}

function alignSelfValue(v: AlignSelf): number {
  return v === "auto" ? ALIGN_AUTO : alignItems(v);
}

const EDGE_BY_INDEX = [EDGE_TOP, EDGE_RIGHT, EDGE_BOTTOM, EDGE_LEFT];

export function applyEdges(
  node: FlexilyNode,
  edges: Edges | null,
  setter: "setPadding" | "setMargin" | "setBorder",
): void {
  if (!edges) return;
  for (let i = 0; i < 4; i++) {
    const e = EDGE_BY_INDEX[i];
    const val = edges[i];
    if (e !== undefined && val !== undefined) node[setter](e, val);
  }
}

export function applySize(
  node: FlexilyNode,
  w: SizeValue | undefined,
  h: SizeValue | undefined,
): void {
  const pw = parseSize(w);
  const ph = parseSize(h);
  if (pw) {
    if (pw.kind === "px") node.setWidth(pw.value);
    else node.setWidthPercent(pw.value);
  }
  if (ph) {
    if (ph.kind === "px") node.setHeight(ph.value);
    else node.setHeightPercent(ph.value);
  }
}

export function applyMainAxis(
  node: FlexilyNode,
  direction: FlexDirection,
  justify: Justify | undefined,
): void {
  node.setFlexDirection(flexDirection(direction));
  if (justify) node.setJustifyContent(justifyContent(justify));
}

export function applyContainerProps(
  node: FlexilyNode,
  props: FlexProps & { borderSize?: EdgeValue },
  rtl: boolean,
): void {
  applyMainAxis(node, props.flexDirection ?? "row", props.justifyContent);
  if (props.alignItems) node.setAlignItems(alignItems(props.alignItems));
  if (props.gap !== undefined) node.setGap(GUTTER_ALL, props.gap);
  if (props.rowGap !== undefined) node.setGap(GUTTER_ROW, props.rowGap);
  if (props.columnGap !== undefined) node.setGap(GUTTER_COLUMN, props.columnGap);
  applyEdges(node, flowEdges(props.padding, rtl), "setPadding");
  // A `Block`'s border occupies layout space the way CSS's does: it insets the
  // content box without changing the node's own size (flexily sizes
  // border-box). `Flex` has no border of its own, so this is a no-op there.
  applyEdges(node, flowEdges(props.borderSize, rtl), "setBorder");
}

/** `rtl` is the parent's: it decides which way the child's margins are mirrored. */
export function applyChildProps(node: FlexilyNode, props: FlexChildProps, rtl: boolean): void {
  if (props.flexGrow !== undefined) node.setFlexGrow(props.flexGrow);
  if (props.flexShrink !== undefined) node.setFlexShrink(props.flexShrink);
  if (props.flexBasis !== undefined) node.setFlexBasis(props.flexBasis);
  if (props.alignSelf !== undefined) node.setAlignSelf(alignSelfValue(props.alignSelf));
  applyEdges(node, flowEdges(props.margin, rtl), "setMargin");
}

type KonvaTextInternal = Konva.Text & {
  _setTextData: () => void;
  textArr: { text: string; width: number }[];
};

/** Wider than any text. */
const UNLIMITED = 1e9;

type TextSize = { width: number; height: number };

/**
 * What flexily asked about one auto-width text in a row.
 *
 * flexily settles the text's width first, then measures it once more without a
 * width and keeps only the height. `avail` is the width to answer that with: the
 * last one it did mention, until {@link settleRowText} knows the final one.
 */
type RowText = {
  measure: (avail: number) => TextSize;
  avail: number;
  settled: number | null;
  /**
   * Every height answered without a width. Any of them can be the one a row kept:
   * a column measures a hugging row at its own width before laying it out wider.
   */
  heights: Set<number>;
};

const textMeasures = new WeakMap<FlexilyNode, (avail: number) => TextSize>();

/** How big the text on `node` is when it wraps at a width, `Infinity` for no limit. */
export function textMeasure(node: FlexilyNode): ((avail: number) => TextSize) | undefined {
  return textMeasures.get(node);
}

const rowTexts = new WeakMap<FlexilyNode, RowText>();

/** Have flexily size `node` with `measure`, which gets the width to wrap at. */
function setWrapMeasure(
  node: FlexilyNode,
  parentIsColumn: boolean,
  measureAt: (avail: number) => TextSize,
): void {
  // `node` only lives for one layout, which asks for the same widths repeatedly.
  const sizes = new Map<number, TextSize>();
  const measure = (avail: number): TextSize => {
    let size = sizes.get(avail);
    if (!size) {
      size = measureAt(avail);
      sizes.set(avail, size);
    }
    return size;
  };
  textMeasures.set(node, (avail) => measure(Math.min(avail, UNLIMITED)));
  if (parentIsColumn) {
    // flexily quirk: from the flex-basis path, args are (mainAxis, mainMode, crossAxis, crossMode).
    // For a column parent, the cross-axis (width we want to wrap to) is the THIRD arg.
    node.setMeasureFunc((arg0, _mode, arg2) =>
      measure([arg2, arg0].find((c) => Number.isFinite(c) && c > 0) ?? UNLIMITED),
    );
    return;
  }
  // In a row the first arg is the width on every path. The third is a height.
  const text: RowText = { measure, avail: UNLIMITED, settled: null, heights: new Set() };
  rowTexts.set(node, text);
  node.setMeasureFunc((width) => {
    if (width > 0 && width < UNLIMITED) {
      text.avail = width;
      return measure(width);
    }
    // `NaN` is a row that doesn't know its width yet.
    if (Number.isNaN(width)) text.avail = UNLIMITED;
    const size = measure(text.avail);
    if (text.settled === null) {
      text.heights.add(size.height);
      return size;
    }
    // Only the height: another width would change how the row shares its space.
    return { width: size.width, height: measure(text.settled).height };
  });
}

/**
 * Run `layout`, and again if a text in a row came out at a width where it has
 * another height than flexily was told. That takes a text that shrank, one with a
 * `flexBasis`, or a hugging row wider than the column it is in.
 */
export function layoutRowText(nodes: readonly FlexilyNode[], layout: () => void): void {
  const texts = nodes.flatMap((node) => {
    const text = rowTexts.get(node);
    return text ? [{ node, text }] : [];
  });
  for (const { node, text } of texts) {
    // A new width may be coming, so what the last layout settled on is void.
    if (text.settled !== null) node.markDirty();
    text.avail = UNLIMITED;
    text.settled = null;
    text.heights.clear();
  }
  layout();
  let stale = false;
  for (const { node, text } of texts) {
    if (settleRowText(node, text)) stale = true;
  }
  if (!stale) return;
  // Start where the first layout did, so every text comes out as wide again.
  for (const { text } of texts) text.avail = UNLIMITED;
  layout();
}

/** Note the width `node` came out at. Returns whether its height is wrong for it. */
function settleRowText(node: FlexilyNode, text: RowText): boolean {
  if (text.heights.size === 0) return false;
  // Text squeezed to nothing isn't wrapped at every letter, it runs over.
  const width = node.getComputedWidth() || UNLIMITED;
  const { height } = text.measure(width);
  if (text.heights.size === 1 && text.heights.has(height)) return false;
  text.settled = width;
  node.markDirty();
  return true;
}

export function setTextMeasure(node: FlexilyNode, text: Konva.Text, parentIsColumn: boolean): void {
  if (text.attrs.wrap === undefined) text.wrap("word");
  setWrapMeasure(node, parentIsColumn, (w) => {
    const prevWidth = text.attrs.width;
    text.width(w);
    const ti = text as KonvaTextInternal;
    ti._setTextData();
    const lines = ti.textArr.length || 1;
    const fontSize = text.fontSize();
    const lineHeight = text.lineHeight();
    const padding = text.padding() ?? 0;
    const longest = ti.textArr.reduce((m, l) => Math.max(m, l.width), 0);
    // Konva's per-line width (a sum of word widths) can fall a subpixel short of
    // the width actually needed to render that line without wrapping. Writing the
    // measured width back verbatim would then force a spurious extra wrap (e.g. a
    // short label spilling its last word onto a second line), so round up.
    const measuredW = Math.ceil(longest) + padding * 2 + 1;
    const measuredH = lines * fontSize * lineHeight + padding * 2;
    text.setAttr("width", prevWidth);
    return { width: Math.min(measuredW, w), height: measuredH };
  });
}

/**
 * Structural view of the `Text` wrapper — typed here (rather than imported)
 * so this leaf module stays free of a cycle through `text.ts`.
 */
type TextWrapper = {
  _measureForFlex: (avail: number) => TextSize;
};

export function setTextWrapperMeasure(
  node: FlexilyNode,
  wrapper: TextWrapper,
  parentIsColumn: boolean,
): void {
  setWrapMeasure(node, parentIsColumn, (avail) => {
    const { width, height } = wrapper._measureForFlex(avail);
    // flexily rounds a laid-out width to whole pixels. Rounded down, the text no
    // longer fits its own box and wraps again, so ask for a whole width.
    const whole = Math.ceil(width);
    return { width: Math.min(whole, avail), height };
  });
}

/** The size of a raw `Konva.Image`'s bitmap, 0 while it has none. */
export function imageSize(image: Konva.Image): { width: number; height: number } {
  const src = image.image() as HTMLImageElement | HTMLCanvasElement | undefined;
  if (!src) return { width: 0, height: 0 };
  if ("naturalWidth" in src) return { width: src.naturalWidth, height: src.naturalHeight };
  return { width: src.width, height: src.height };
}

export function setImageMeasure(node: FlexilyNode, image: Konva.Image): void {
  const { width, height } = imageSize(image);
  if (width > 0 && height > 0) {
    node.setMeasureFunc(() => ({ width, height }));
  }
}

export { FlexilyNode };
