import {
  ALIGN_FLEX_START,
  ALIGN_STRETCH,
  DIRECTION_LTR,
  FLEX_DIRECTION_ROW,
  UNIT_PERCENT,
  UNIT_POINT,
} from "flexily/classic";
import { findClip, findComposition, findSequence } from "../../engine/ancestry.js";
import Konva, { isKonvaImage, isKonvaText } from "../../konva.js";
import {
  isKMLayoutNode,
  type KMLayoutNode,
  type LayoutBox,
  ownDirection,
  resolveDirection,
} from "../contract.js";
import { type Measurement, type MeasureOptions, measure as measureNode } from "../measure.js";
import {
  declaredHeight,
  declaredWidth,
  enterLayout,
  exitLayout,
  fitToBox,
  markLaidOut,
  Sized,
  type SizedApi,
  withOwnGeometry,
} from "../size.js";
import {
  applyChildProps,
  applyContainerProps,
  applyMainAxis,
  applySize,
  FlexilyNode,
  flowEdges,
  layoutRowText,
  parseSize,
  setImageMeasure,
  setTextMeasure,
  textMeasure,
} from "./engine.js";
import {
  type Axis,
  type HeldPercents,
  hasDefiniteHeight,
  holdFilledText,
  holdPercents,
  isSized,
  pin,
  pinFilled,
  resolvedAlign,
  resolveHeights,
  resolveWidths,
} from "./percent.js";
import { layoutRecord, type PlacedNode, placeAgain, readInputs, takesPart } from "./record.js";
import type { EdgeValue, FlexChildProps, FlexConfig, FlexProps, SizeValue } from "./types.js";
import {
  breakLines,
  computed,
  dropPercent,
  flipAlign,
  insets,
  isColumn,
  isWrapping,
  margins,
  outerSize,
  placeLines,
  roomFor,
  type Squeezes,
  setContentBox,
  setSize,
} from "./wrap.js";

const FLEX_KEYS = [
  "direction",
  "flexDirection",
  "justifyContent",
  "alignItems",
  "flexWrap",
  "gap",
  "rowGap",
  "columnGap",
  "padding",
  "flexGrow",
  "flexShrink",
  "flexBasis",
  "alignSelf",
  "margin",
] as const;

function pickKonvaConfig(config: FlexConfig): Konva.GroupConfig {
  const out: Record<string, unknown> = { ...config };
  for (const k of FLEX_KEYS) delete out[k];
  // width/height pass through untouched: `Sized` reads `%`/`"auto"` off them.
  return out as Konva.GroupConfig;
}

export class Flex extends Sized(Konva.Group) implements KMLayoutNode {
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

  readonly _kmRole = "container" as const;

  constructor(config: FlexConfig) {
    super(pickKonvaConfig(config));
    this.setAttrs({
      direction: config.direction,
      flexDirection: config.flexDirection,
      justifyContent: config.justifyContent,
      alignItems: config.alignItems,
      flexWrap: config.flexWrap,
      gap: config.gap,
      rowGap: config.rowGap,
      columnGap: config.columnGap,
      padding: config.padding,
      flexGrow: config.flexGrow,
      flexShrink: config.flexShrink,
      flexBasis: config.flexBasis,
      alignSelf: config.alignSelf,
      margin: config.margin,
    });
  }

  computeLayout(): void {
    layoutRoot(this);
  }

  /** @internal — {@link KMLayoutNode}: lay self out as a flex root (Sequence calls this). */
  _kmComputeLayout(): void {
    this.computeLayout();
  }

  /** @internal — {@link KMLayoutNode}: write the computed box back (nested in a parent flex). */
  _kmPlace(box: LayoutBox): void {
    this.x(box.left);
    this.y(box.top);
    this._kmBoxWidth(box.width);
    this._kmBoxHeight(box.height);
  }

  /** Measure this node's stage-space bounds — see {@link measureNode}. */
  measure(opts?: MeasureOptions): Measurement {
    return measureNode(this, opts);
  }
}

/**
 * Lay out a Konva.Group as a Flexily root: build the layout tree from the
 * group's attrs + children, compute, and write positions/sizes back.
 *
 * The root's own size is always written back, so `width()` on a hugging root
 * reports what it hugged to.
 *
 * flexily always runs left to right: its right-to-left mode gives a hugging row
 * a `NaN` width. A right-to-left container is laid out as its mirror image
 * instead. Its left and right edges trade places going in ({@link flowEdges}),
 * and {@link collectBoxes} flips its children's x coming out.
 *
 * When nothing it reads changed since the last time, it only puts the boxes
 * back. See {@link LayoutRecord}.
 */
export function layoutRoot(group: Konva.Group & SizedApi): void {
  enterLayout();
  try {
    const w = rootSize(group, declaredWidth(group), "width");
    const h = rootSize(group, declaredHeight(group), "height");

    const rtl = resolveDirection(group) === "rtl";
    const record = layoutRecord(group);
    const { boxes } = record;
    // Stays null if anything below throws, so a half-done layout is never reused.
    record.boxes = null;
    const changed = record.update((r) => readInputs(r, group, w, h, rtl));
    if (!changed && boxes) {
      if (again) {
        record.boxes = boxes;
        return;
      }
      group._kmBoxWidth(record.width);
      group._kmBoxHeight(record.height);
      for (const node of boxes) place(node, true);
      record.boxes = boxes;
      markLaidOut(group);
      return;
    }
    record.version += 1;

    const ref: ContainerRef = { group, attrs: group.attrs as FlexProps, rtl };
    const laidOut = arrangeRoot(ref, { width: w, height: h });
    record.width = laidOut.width;
    record.height = laidOut.height;
    group._kmBoxWidth(record.width);
    group._kmBoxHeight(record.height);
    if (again && boxes) {
      const last = new Map(boxes.map((node) => [node.konva, node]));
      for (const node of laidOut.boxes) placeKeeping(node, last.get(node.konva));
    } else {
      for (const node of laidOut.boxes) place(node, false);
    }
    record.boxes = laidOut.boxes;
  } finally {
    exitLayout();
  }
  markLaidOut(group);
}

/**
 * Lay out a root. A shape with one radius is as wide as its height makes it, and
 * a column only settles heights once the widths are in. So when a column resized
 * one, lay out once more with the width it is drawn at.
 *
 * Never more than once. What the new widths move, such as text that wraps
 * elsewhere, can change a height again. The shape then stays at the height its
 * width was taken from, or it would cover its neighbours.
 */
function arrangeRoot(ref: ContainerRef, size: Size): LaidOut {
  const definite = size.height !== undefined;
  const first = arrange(ref, size, definite, { sizes: new Map(), drawn: null });
  const drawn: Drawn = new Map();
  let resized = false;
  for (const { konva, box } of first.boxes) {
    const width = isKMLayoutNode(konva) ? konva._kmDrawnWidth?.(box.height) : undefined;
    if (!width) continue;
    drawn.set(konva, { width: width.drawn, height: box.height });
    if (width.drawn !== width.own) resized = true;
  }
  if (!resized) return first;
  const second = arrange(ref, size, definite, { sizes: new Map(), drawn });
  for (const { konva, box } of second.boxes) {
    const at = drawn.get(konva);
    if (!at) continue;
    box.height = Math.min(box.height, at.height);
    if (box.height < at.height) alignNarrower(konva, box);
  }
  return second;
}

/** Line up a round shape that came out lower, and so narrower, than the width kept for it. */
function alignNarrower(konva: Konva.Node, box: LayoutBox): void {
  const parent = konva.getParent();
  const width = isKMLayoutNode(konva) ? konva._kmDrawnWidth?.(box.height)?.drawn : undefined;
  if (!parent || !width || !isColumn(parent.attrs)) return;
  const { alignSelf } = konva.attrs as FlexChildProps;
  const align = alignSelf && alignSelf !== "auto" ? alignSelf : parent.attrs.alignItems;
  const share = align === "center" ? 0.5 : align === "flex-end" ? 1 : 0;
  const before = resolveDirection(parent) === "rtl" ? 1 - share : share;
  box.left += Math.round((box.width - width) * before);
  box.width = width;
}

/** Whether {@link layOutAgain} runs. */
let again = false;

/**
 * @internal Run `layouts` as the second layout of one frame, after a load told
 * a size. Updaters and listeners may have moved or resized nodes since the
 * first one, and that stays: a layout whose inputs didn't change does nothing,
 * and in one that did, a node keeps each value that isn't the one layout wrote.
 */
export function layOutAgain(layouts: () => void): void {
  again = true;
  try {
    layouts();
  } finally {
    again = false;
  }
}

/** Place a node, except for what something else wrote on it since `last`. */
function placeKeeping(node: PlacedNode, last: PlacedNode | undefined): void {
  const { konva } = node;
  const { x, y, width, height } = konva.attrs;
  place(node, false);
  const was = last?.wrote;
  if (!was) return;
  if (!Object.is(x, was.x)) konva.x(x);
  if (!Object.is(y, was.y)) konva.y(y);
  // Text sizes itself when its font loads.
  if (isKMLayoutNode(konva) && konva._kmMeasureLines) return;
  const sized = konva as Konva.Node & Partial<SizedApi>;
  if (!Object.is(width, was.width)) {
    if (sized._kmBoxWidth) sized._kmBoxWidth(width);
    else konva.width(width);
  }
  if (!Object.is(height, was.height)) {
    if (sized._kmBoxHeight) sized._kmBoxHeight(height);
    else konva.height(height);
  }
}

/** Wider than any text. */
const UNLIMITED = 1e9;

type FlexNode = ReturnType<typeof FlexilyNode.create>;

type Pair = {
  konva: Konva.Node;
  flex: FlexNode;
  /** The containing flex node, its Konva attrs, and its direction. */
  parent: ParentRef;
  /** Percentages waiting for the parent's size. */
  held: HeldPercents;
};

type ParentRef = {
  flex: FlexNode;
  attrs: FlexProps & { borderSize?: EdgeValue };
  rtl: boolean;
  /**
   * Set for one line of a wrapping container: what percentages in it are a share
   * of, where that isn't the size of the line. `undefined` makes them `auto`.
   */
  line?: Size;
};

type Size = { width?: number | undefined; height?: number | undefined };

/** A container to lay out. */
type ContainerRef = { group: Konva.Container; attrs: ParentRef["attrs"]; rtl: boolean };

/** What a container came out as. The boxes are relative to the container each node is in. */
type LaidOut = { width: number; height: number; boxes: PlacedNode[] };

/** The width each round shape is drawn at, and the height that came from. */
type Drawn = Map<Konva.Node, { width: number; height: number }>;

/** What one pass over a root knows already. */
type Measured = {
  /** Sizes of wrapping containers, by container and room. */
  sizes: Map<Konva.Node, Map<string, { width: number; height: number }>>;
  /** Set in the second pass. See {@link arrangeRoot}. */
  drawn: Drawn | null;
};

/**
 * A wrapping container inside another layout. That layout only sees `content`,
 * one child as big as the lines take up. The lines get a layout of their own,
 * first to measure them and, once the container's size is final, to place them.
 */
type WrapPair = ContainerRef & {
  flex: FlexNode;
  content: FlexNode;
  /** The width it would have with nothing in the way. */
  natural: number;
  /** The height its lines take up at the width it got. */
  tall: number;
};

type Tree = {
  root: FlexNode;
  size: Size;
  pairs: Pair[];
  wraps: WrapPair[];
  measured: Measured;
};

/**
 * Lay out one container at `size`. A side left out hugs the content.
 * `definite` says whether the height counts as known for percentages in it.
 */
function arrange(ref: ContainerRef, size: Size, definite: boolean, measured: Measured): LaidOut {
  if (isWrapping(ref.attrs)) return arrangeLines(ref, size, definite, measured, false);
  const tree = createTree(ref, size, measured);
  buildChildren(ref.group.getChildren(), tree.pairs, tree.wraps, {
    flex: tree.root,
    attrs: ref.attrs,
    rtl: ref.rtl,
  });
  setDrawnWidths(tree);
  settle(tree);
  const width = tree.root.getComputedWidth();
  const boxes = collectBoxes(tree, width);
  const height = tree.root.getComputedHeight();
  tree.root.freeRecursive();
  return { width, height, boxes };
}

function createTree(ref: ContainerRef, size: Size, measured: Measured): Tree {
  const root = FlexilyNode.create();
  applyContainerProps(root, ref.attrs, ref.rtl);
  if (size.width !== undefined) root.setWidth(size.width);
  if (size.height !== undefined) root.setHeight(size.height);
  return { root, size, pairs: [], wraps: [], measured };
}

/** Make room for round shapes at the width they are drawn at. See {@link arrangeRoot}. */
function setDrawnWidths({ pairs, measured }: Tree): void {
  if (!measured.drawn) return;
  for (const { konva, flex } of pairs) {
    const at = measured.drawn.get(konva);
    if (at) flex.setWidth(Math.max(0, at.width));
  }
}

/** Run flexily until every percentage and every wrapping container has its size. */
function settle(tree: Tree, line?: Line): void {
  const { root, size, pairs, wraps } = tree;
  const nodes = pairs.map((pair) => pair.flex);
  const layout = () =>
    layoutRowText(nodes, () => root.calculateLayout(size.width, size.height, DIRECTION_LTR));
  for (const wrap of wraps) setNaturalWidth(wrap, tree.measured);
  const texts = line ? widthsFirst(pairs) : null;
  if (line?.column) {
    // What is inside the items has to count before the items get their widths.
    holdFilledText(
      pairs.filter(({ parent }) => parent.flex !== root),
      true,
    );
    fitColumnItems(tree, line);
  }
  holdFilledText(pairs, line !== undefined);
  layout();
  if (cutToRoom(tree, "width", line)) layout();
  resolveWidths(pairs, layout);
  if (line && !line.column) fitRowItems(tree, line);
  if (line) pinFilled(pairs, "width", layout);
  if (wraps.length > 0 || line) {
    for (const wrap of wraps) setContentHeight(wrap, tree.measured);
    texts?.wrap();
    layout();
    if (cutToRoom(tree, "height", line)) layout();
  }
  resolveHeights(pairs, layout);
  if (widenColumns(tree)) {
    texts?.unwrap();
    layout();
    if (cutToRoom(tree, "width", line)) layout();
    if (texts) {
      texts.wrap();
      layout();
    }
  }
  if (line) pinFilled(pairs, "height", layout);
}

/**
 * flexily workaround: it works out widths and heights together, and asks a text
 * how tall it is before the text has its width, or with a height for the width
 * to wrap at. In a line, let the text say how wide it is first. Once the widths
 * are settled, `wrap` makes it as tall as it is at the width it got.
 */
function widthsFirst(pairs: Pair[]): { wrap: () => void; unwrap: () => void } {
  const texts: { flex: FlexNode; at: number | undefined }[] = [];
  for (const { flex, parent } of pairs) {
    const measure = flex.measureFunc;
    if (!measure) continue;
    const column = isColumn(parent.attrs);
    const measureAt = textMeasure(flex);
    if (!measureAt) {
      if (column || isSized(flex, "width")) continue;
      flex.setMeasureFunc((width, widthMode, height, heightMode) =>
        measure(isWidth(width) ? width : UNLIMITED, widthMode, height, heightMode),
      );
      continue;
    }
    const known = new Map<number, ReturnType<typeof measureAt>>();
    const sizeAt = (width: number) => {
      let size = known.get(width);
      if (!size) {
        size = measureAt(width);
        known.set(width, size);
      }
      return size;
    };
    const text: (typeof texts)[number] = { flex, at: undefined };
    texts.push(text);
    flex.setMeasureFunc((width) => {
      const own = sizeAt(isWidth(width) ? width : Number.POSITIVE_INFINITY);
      return text.at === undefined ? own : { width: own.width, height: sizeAt(text.at).height };
    });
  }
  return {
    wrap: () => {
      for (const text of texts) {
        const width = computed(text.flex, "width");
        text.at = isWidth(width) ? width : Number.POSITIVE_INFINITY;
        text.flex.markDirty();
      }
    },
    unwrap: () => {
      for (const text of texts) {
        text.at = undefined;
        text.flex.markDirty();
      }
    },
  };
}

function isWidth(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

/** A line of a wrapping container, laid out as a container that doesn't wrap. */
type Line = {
  column: boolean;
  /** The size of the content box of the whole container. */
  room: Size;
  /** Every child is here and none grows or shrinks, to see how long each one is. */
  measuring: boolean;
};

/**
 * Lay out a wrapping container. Find how long each child is, split them into
 * lines, lay each line out to see how thick it is, then lay it out again in the
 * strip of the container it gets. That strip is made with padding, so the boxes
 * come out relative to the container.
 */
function arrangeLines(
  ref: ContainerRef,
  size: Size,
  definite: boolean,
  measured: Measured,
  measureOnly: boolean,
): LaidOut {
  const { attrs } = ref;
  const column = isColumn(attrs);
  const main: Axis = column ? "height" : "width";
  const cross: Axis = column ? "width" : "height";
  const mainGap = (column ? attrs.rowGap : attrs.columnGap) ?? attrs.gap ?? 0;
  const crossGap = (column ? attrs.columnGap : attrs.rowGap) ?? attrs.gap ?? 0;
  const children = ref.group.getChildren().filter(takesPart);

  const frame = createTree(ref, {}, measured).root;
  const mainInsets = insets(frame, main);
  const crossInsets = insets(frame, cross);
  frame.freeRecursive();
  const inner = (px: number | undefined, taken: number) =>
    px === undefined ? undefined : Math.max(0, px - taken);
  const crossRoom = inner(size[cross], crossInsets);
  // A height that comes from the content counts for nothing in a percentage. A
  // width does count, once it is known.
  const crossBase = column || definite ? crossRoom : undefined;

  /** Lay `items` out in one line, `strip` being its place across the container. */
  const layLine = (
    items: Konva.Node[],
    mainRoom: number | undefined,
    basis: ReadonlyMap<Konva.Node, number> | null,
    strip: { before: number; size: number; of: number } | null,
  ): Tree => {
    const tree = createTree(ref, {}, measured);
    const { root, pairs } = tree;
    // A column as tall as its content has no height for percentages deeper down.
    if (mainRoom !== undefined && (!column || definite)) {
      setSize(root, main, mainRoom + mainInsets);
    }
    if (strip) setContentBox(root, cross, strip.before, strip.size);
    for (const axis of ["width", "height"] as const) {
      const { unit, value } = axis === "width" ? root.getWidth() : root.getHeight();
      if (unit === UNIT_POINT) tree.size[axis] = value;
    }
    const shares: Size = { [cross]: strip && column ? strip.of : crossBase };
    if (mainRoom === undefined || (column && !definite)) shares[main] = undefined;
    buildChildren(items, pairs, tree.wraps, { flex: root, attrs, rtl: ref.rtl, line: shares });
    setDrawnWidths(tree);
    for (const pair of pairs) {
      if (pair.parent.flex !== root) continue;
      const { flex, konva } = pair;
      if (attrs.flexWrap === "wrap-reverse") flipAlign(flex, root, cross);
      const { unit } = main === "width" ? flex.getWidth() : flex.getHeight();
      const own = basis?.get(konva);
      if (!basis) {
        flex.setFlexGrow(0);
        flex.setFlexShrink(0);
      } else if (own !== undefined && (column || flex.getFlexGrow() > 0)) {
        // Start from the length that decided the line. flexily would measure it
        // again, and get something else: 0 for a growing text, for one.
        const sized = unit === UNIT_POINT || unit === UNIT_PERCENT;
        if (!sized && flex.getFlexBasis().unit !== UNIT_POINT) flex.setFlexBasis(own);
      }
    }
    const room = column ? { width: crossRoom, height: mainRoom } : { width: mainRoom };
    settle(tree, { column, room, measuring: !basis });
    return tree;
  };
  const items = (tree: Tree) => tree.pairs.filter((pair) => pair.parent.flex === tree.root);

  const flat = layLine(children, inner(size[main], mainInsets), null, null);
  const lengths = new Map<Konva.Node, number>();
  const outer: number[] = [];
  for (const { konva, flex } of items(flat)) {
    const length = outerSize(flex, main, inner(size[main], mainInsets));
    outer.push(length);
    lengths.set(konva, Math.max(0, length - margins(flex, main)));
  }
  flat.root.freeRecursive();
  if (size[main] === undefined) {
    const gaps = mainGap * Math.max(0, outer.length - 1);
    const length = outer.reduce((sum, own) => sum + own, gaps + mainInsets);
    // Rounded up, or the last item would no longer fit.
    const whole = Math.max(0, Math.ceil(length - 0.01));
    return arrangeLines(ref, { ...size, [main]: whole }, definite, measured, measureOnly);
  }
  const mainRoom = Math.max(0, size[main] - mainInsets);

  let start = 0;
  const lines = breakLines(outer, mainRoom, mainGap).map((count) => {
    const line = children.slice(start, start + count);
    start += count;
    return line;
  });
  const thickness = lines.map((line) => {
    const tree = layLine(line, mainRoom, lengths, null);
    const sizes = items(tree).map(({ flex }) => outerSize(flex, cross, crossBase));
    tree.root.freeRecursive();
    return Math.max(0, ...sizes);
  });
  const used = thickness.reduce((sum, own) => sum + own, crossGap * Math.max(0, lines.length - 1));
  const hugged = Math.max(0, Math.ceil(used + crossInsets - 0.01));
  const width = column ? (size.width ?? hugged) : mainRoom + mainInsets;
  const height = column ? mainRoom + mainInsets : (size.height ?? hugged);
  const result: LaidOut = {
    width: Math.round(Math.max(width, column ? crossInsets : 0)),
    height: Math.round(Math.max(height, column ? 0 : crossInsets)),
    boxes: [],
  };
  if (measureOnly) return result;

  const strips = placeLines(
    thickness,
    crossGap,
    crossRoom ?? used,
    attrs.flexWrap === "wrap-reverse",
  );
  strips.forEach((strip, i) => {
    const of = crossRoom ?? used;
    const tree = layLine(lines[i] ?? [], mainRoom, lengths, { ...strip, of });
    result.boxes.push(...collectBoxes(tree, result.width));
    tree.root.freeRecursive();
  });
  return result;
}

/** Measure a wrapping container, with either side left out if it isn't known. */
function measureLines(ref: ContainerRef, size: Size, measured: Measured, definite = false) {
  let sizes = measured.sizes.get(ref.group);
  if (!sizes) {
    sizes = new Map();
    measured.sizes.set(ref.group, sizes);
  }
  const key = `${size.width} ${size.height} ${ref.rtl} ${definite}`;
  let known = sizes.get(key);
  if (!known) {
    known = arrangeLines(ref, size, definite, measured, true);
    sizes.set(key, known);
  }
  return known;
}

/** Let an unsized wrapping container start out as wide as its content on one line. */
function setNaturalWidth(wrap: WrapPair, measured: Measured): void {
  if (isSized(wrap.flex, "width")) return;
  const { unit, value } = wrap.flex.getHeight();
  // Only a column's width depends on its height.
  const height = isColumn(wrap.attrs) && unit === UNIT_POINT ? value : undefined;
  wrap.natural = measureLines(wrap, { height }, measured, height !== undefined).width;
  wrap.content.setWidth(Math.max(0, wrap.natural - insets(wrap.flex, "width")));
}

/** Fix a wrapping container at the width it got, and make it as tall as its lines there. */
function setContentHeight(wrap: WrapPair, measured: Measured): void {
  const { flex, content } = wrap;
  const width = computed(flex, "width");
  if (!isSized(flex, "width")) pin(flex, "width");
  content.setWidth(Math.max(0, width - insets(flex, "width")));
  wrap.tall = measureLines(wrap, { width }, measured).height;
  content.setHeight(Math.max(0, wrap.tall - insets(flex, "height")));
}

/**
 * Cut the containers that wrap along `axis`, or hug across it, back to the room
 * there is. Returns whether any changed.
 */
function cutToRoom(tree: Tree, axis: Axis, line: Line | undefined): boolean {
  const cuttable = tree.wraps.filter(
    (wrap) => (axis === "width" || isColumn(wrap.attrs)) && !isSized(wrap.flex, axis),
  );
  if (cuttable.length === 0) return false;
  const fixed = new Set(
    tree.pairs.filter((p) => p.konva.attrs.flexShrink === 0).map((p) => p.flex),
  );
  const shrinkable = new Set<FlexNode>();
  for (const { flex } of cuttable) {
    for (let node: FlexNode | null = flex; node; node = node.getParent()) {
      if (!fixed.has(node)) shrinkable.add(node);
    }
  }
  const alone = line?.measuring ? tree.root : null;
  const squeezes: Squeezes = new Map();
  const cuts = cuttable
    .map(({ flex, content }) => ({
      flex,
      content,
      size: computed(flex, axis),
      room: roomFor(flex, axis, shrinkable, alone, squeezes),
    }))
    .filter(({ size, room }) => size > room);
  for (const { flex, content, room } of cuts) {
    setSize(content, axis, Math.max(0, room - insets(flex, axis)));
  }
  return cuts.length > 0;
}

/**
 * The width of a hugging column that wraps depends on its height, which is
 * settled last. Now that it is, make room for the lines it really has.
 */
function widenColumns(tree: Tree): boolean {
  let changed = false;
  for (const wrap of tree.wraps) {
    const width = computed(wrap.flex, "width");
    if (!isColumn(wrap.attrs) || width !== wrap.natural) continue;
    const height = computed(wrap.flex, "height");
    // Percentage heights can still split a column that fits, once the layout has a height.
    if (height >= wrap.tall && !hasDefiniteHeight(tree.root)) continue;
    const definite = hasDefiniteHeight(wrap.flex);
    const own = measureLines(wrap, { height }, tree.measured, definite).width;
    if (own === width) continue;
    wrap.flex.setWidthAuto();
    wrap.content.setWidth(Math.max(0, own - insets(wrap.flex, "width")));
    changed = true;
  }
  return changed;
}

/**
 * Give an item the size its percentage stands for. It is a share of the whole
 * container, `base`, and flexily would take it from the line. Without a `base`
 * it counts as `auto`.
 */
function sizeShare(
  { konva, flex, held }: Pick<Pair, "konva" | "flex" | "held">,
  axis: Axis,
  base: number | undefined,
): void {
  const declared = parseSize(axis === "width" ? declaredWidth(konva) : declaredHeight(konva));
  if (declared?.kind !== "pct") return;
  if (base !== undefined) setSize(flex, axis, (declared.value * base) / 100);
  else if (held[axis] === undefined) dropPercent(flex, axis);
  delete held[axis];
  if (isKMLayoutNode(konva)) konva._kmMeasureNatural?.(flex);
}

/**
 * Fix the items of a row at the widths they came to. flexily measures an item
 * without a width again when it works out the height, with the wrong width. A
 * container that just hugs its content is left alone: it comes out the same,
 * and with a width flexily takes the margins of containers in it off twice.
 */
function fitRowItems(tree: Tree, line: Line): void {
  const room = line.room.width;
  for (const { flex, parent } of tree.pairs) {
    if (parent.flex !== tree.root) continue;
    const { unit } = flex.getWidth();
    const auto = unit !== UNIT_POINT && unit !== UNIT_PERCENT;
    const flexible =
      flex.getFlexGrow() > 0 || flex.getFlexShrink() > 0 || flex.getFlexBasis().unit === UNIT_POINT;
    if (!flexible && (!auto || !flex.hasMeasureFunc())) continue;
    pin(flex, "width");
    if (auto && flex.hasMeasureFunc() && room !== undefined) {
      const most = Math.max(0, room - margins(flex, "width"));
      if (computed(flex, "width") > most) flex.setWidth(most);
    }
  }
}

/**
 * Settle the widths of a column's items that have none: as wide as their
 * content, at most as wide as the container. The column itself can't say how
 * wide it is yet, and `Text` asks to fill it.
 */
function fitColumnItems(tree: Tree, line: Line): void {
  const { root, size, pairs } = tree;
  const items = pairs.filter(({ flex, konva, parent }) => {
    if (parent.flex !== root) return false;
    const { unit } = flex.getWidth();
    return unit !== UNIT_POINT && (unit !== UNIT_PERCENT || declaredWidth(konva) === undefined);
  });
  if (items.length === 0) return;
  const filled = new Set(items.filter(({ flex }) => flex.getWidth().unit === UNIT_PERCENT));
  for (const { flex } of filled) flex.setWidthAuto();
  root.setWidthAuto();
  root.setHeightAuto();
  root.calculateLayout(undefined, undefined, DIRECTION_LTR);
  for (const pair of items) {
    const { flex } = pair;
    const most =
      line.room.width === undefined
        ? Number.POSITIVE_INFINITY
        : Math.max(0, line.room.width - margins(flex, "width"));
    const own = computed(flex, "width");
    const stretched = resolvedAlign(flex, root) === ALIGN_STRETCH && size.width !== undefined;
    if (stretched) {
      if (filled.has(pair)) flex.setWidthPercent(100);
    } else if (own > most) flex.setWidth(most);
    else if (filled.has(pair)) flex.setWidth(own);
  }
  setSize(root, "width", size.width);
  setSize(root, "height", size.height);
}

/**
 * A root's size in px. A root has no flex parent, so `%` resolves against the
 * composition — `width: "100%"` fills the frame. No size means hug: return
 * `undefined` (not the node's current Konva size), since falling back to the last-computed
 * size would pin a hugging root to its first-tick size. An explicit 0 is a size,
 * and so is a negative one, held at 0.
 */
function rootSize(
  group: Konva.Group,
  size: SizeValue | undefined,
  axis: "width" | "height",
): number | undefined {
  const parsed = parseSize(size);
  if (!parsed) return undefined;
  let px = parsed.value;
  if (parsed.kind === "pct") {
    const comp = findComposition(group);
    if (!comp) return undefined;
    px *= comp[axis]() / 100;
  }
  return Number.isNaN(px) ? undefined : Math.max(0, px);
}

export function buildChildren(
  children: readonly Konva.Node[],
  pairs: Pair[],
  wraps: WrapPair[],
  parent: ParentRef,
): void {
  // Skip the Block's own paint (background, border) and any hidden child (display:none semantics —
  // an invisible node takes no layout space, so staggered/toggled children don't
  // leave gaps).
  const laidOut = children.filter(takesPart);
  const parentIsColumn = (parent.attrs.flexDirection ?? "row").startsWith("column");
  const mirrored = mirrorReverse(parent, laidOut.length);
  laidOut.forEach((child, i) => {
    const node = FlexilyNode.create();
    parent.flex.insertChild(node, mirrored ? 0 : i);
    let held: HeldPercents = {};
    // Before the children are added: how they are laid out depends on it.
    const settleShares = () => {
      const { line } = parent;
      for (const axis of ["width", "height"] as const) {
        if (line && axis in line) sizeShare({ konva: child, flex: node, held }, axis, line[axis]);
      }
    };
    applyChildProps(node, child.attrs as FlexChildProps, parent.rtl);

    if (isKMLayoutNode(child)) {
      // smoove wrapper: it self-describes its layout via the contract.
      if (child._kmRole === "container") {
        const props = child.attrs as FlexProps;
        const own = ownDirection(child);
        const rtl = own ? own === "rtl" : parent.rtl;
        const group = child as unknown as Konva.Container;
        applyContainerProps(node, props, rtl);
        applySize(node, declaredWidth(child), declaredHeight(child));
        held = holdPercents(node, declaredWidth(child), declaredHeight(child));
        settleShares();
        if (isWrapping(props)) {
          // It gives way like its siblings do, or they would lose all the
          // missing space before it wraps.
          const cuttable = parentIsColumn
            ? isColumn(props) && !isSized(node, "height")
            : !isSized(node, "width");
          if (cuttable && child.attrs.flexShrink === undefined) node.setFlexShrink(1);
          wraps.push({
            group,
            attrs: props,
            rtl,
            flex: node,
            content: standIn(node),
            natural: 0,
            tall: 0,
          });
        } else {
          buildChildren(group.getChildren(), pairs, wraps, { flex: node, attrs: props, rtl });
        }
      } else {
        child._kmMeasure?.(node, { parentIsColumn });
        held = holdPercents(node, declaredWidth(child), declaredHeight(child));
        if (held.width !== undefined || held.height !== undefined) child._kmMeasureNatural?.(node);
        settleShares();
      }
    } else if (isKonvaText(child)) {
      // Raw Konva.Text (no wrapper): measure with wrap awareness.
      if (declaredWidth(child) === undefined && parentIsColumn) node.setWidthPercent(100);
      else applySize(node, declaredWidth(child), undefined);
      setTextMeasure(node, child, parentIsColumn);
    } else if (isKonvaImage(child)) {
      // Raw Konva.Image (no wrapper): intrinsic size from the bitmap.
      applySize(node, declaredWidth(child), declaredHeight(child));
      if (declaredWidth(child) === undefined && declaredHeight(child) === undefined) {
        setImageMeasure(node, child);
      }
    } else {
      // Any other raw Konva node: size from numeric width/height attrs.
      const { width: w, height: h } = withOwnGeometry(child, () => child.attrs);
      if (typeof w === "number" && w > 0) node.setWidth(w);
      if (typeof h === "number" && h > 0) node.setHeight(h);
    }

    pairs.push({ konva: child, flex: node, parent, held });
  });
}

/** Give a wrapping container the one child that takes up the space of its lines. */
function standIn(node: FlexNode): FlexNode {
  node.setFlexDirection(FLEX_DIRECTION_ROW);
  node.setAlignItems(ALIGN_FLEX_START);
  const content = FlexilyNode.create();
  node.insertChild(content, 0);
  return content;
}

/**
 * flexily workaround: a `row-reverse`/`column-reverse` container with no main
 * size of its own computes `NaN`, because flexily places its children back from
 * an end it doesn't know yet. Lay it out forwards instead, with `justifyContent`
 * flipped. Returns whether the caller must insert the children in reverse.
 *
 * A line of a wrapping container is always laid out that way. With a size,
 * flexily puts a `column-reverse` child's top margin below it.
 */
function mirrorReverse({ flex, attrs: props, line }: ParentRef, childCount: number): boolean {
  const column = props.flexDirection === "column-reverse";
  if (!column && props.flexDirection !== "row-reverse") return false;
  const { unit } = column ? flex.getHeight() : flex.getWidth();
  if (!line && (unit === UNIT_POINT || unit === UNIT_PERCENT)) return false;

  let justifyContent = props.justifyContent ?? "flex-start";
  if (justifyContent === "flex-start") justifyContent = "flex-end";
  else if (justifyContent === "flex-end") justifyContent = "flex-start";
  // One child has nothing to be spaced from, so it sits at the start: the far end.
  else if (justifyContent === "space-between" && childCount < 2) justifyContent = "flex-end";
  applyMainAxis(flex, column ? "column" : "row", justifyContent);
  return true;
}

/** A numeric edge value, else 0 (percent/undefined edges don't offset the guard). */
function edgeNum(v: unknown): number {
  return typeof v === "number" ? v : 0;
}

/**
 * flexily workaround: `alignItems`/`alignSelf` of `center`/`flex-end` inside
 * a container with a hug (auto) cross size computes the child's cross
 * POSITION as `NaN`, even though every computed SIZE resolves correctly
 * (verified against flexily 0.7.1 directly). Since the parent's cross size is
 * resolved by write-back time, re-derive the offset here. Main-axis positions
 * are never affected.
 */
function fixNaNCross(
  pair: Pair,
  left: number,
  top: number,
  width: number,
  height: number,
): { left: number; top: number } {
  if (!Number.isNaN(left) && !Number.isNaN(top)) return { left, top };
  const { parent } = pair;
  const isRow = !(parent.attrs.flexDirection ?? "row").startsWith("column");
  const pad = flowEdges(parent.attrs.padding, parent.rtl);
  const border = flowEdges(parent.attrs.borderSize, parent.rtl);
  const childAttrs = pair.konva.attrs as FlexChildProps;
  const margin = flowEdges(childAttrs.margin, parent.rtl);
  const align =
    childAttrs.alignSelf && childAttrs.alignSelf !== "auto"
      ? childAttrs.alignSelf
      : (parent.attrs.alignItems ?? "flex-start");
  // Edges tuples are [top, right, bottom, left].
  const cross = isRow
    ? {
        size: parent.flex.getComputedHeight(),
        padStart: edgeNum(pad?.[0]) + edgeNum(border?.[0]),
        padEnd: edgeNum(pad?.[2]) + edgeNum(border?.[2]),
        mStart: edgeNum(margin?.[0]),
        mEnd: edgeNum(margin?.[2]),
        child: height,
      }
    : {
        size: parent.flex.getComputedWidth(),
        padStart: edgeNum(pad?.[3]) + edgeNum(border?.[3]),
        padEnd: edgeNum(pad?.[1]) + edgeNum(border?.[1]),
        mStart: edgeNum(margin?.[3]),
        mEnd: edgeNum(margin?.[1]),
        child: width,
      };
  const free = cross.size - cross.padStart - cross.padEnd - cross.mStart - cross.mEnd - cross.child;
  const offset =
    align === "center" && Number.isFinite(free)
      ? Math.max(free / 2, 0)
      : align === "flex-end" && Number.isFinite(free)
        ? Math.max(free, 0)
        : 0; // flex-start & stretch pin to the start edge
  const pos = cross.padStart + cross.mStart + offset;
  return isRow
    ? { left: Number.isNaN(left) ? 0 : left, top: Number.isNaN(top) ? pos : top }
    : { left: Number.isNaN(left) ? pos : left, top: Number.isNaN(top) ? 0 : top };
}

/**
 * The box of every node in `tree`, wrapped ones included. `rootWidth` is the
 * width right-to-left positions are mirrored in.
 */
function collectBoxes(tree: Tree, rootWidth: number): PlacedNode[] {
  const boxes = tree.pairs.map((pair) => {
    const { konva, flex, parent } = pair;
    const width = flex.getComputedWidth();
    const height = flex.getComputedHeight();
    const placed = fixNaNCross(pair, flex.getComputedLeft(), flex.getComputedTop(), width, height);
    const around = parent.flex === tree.root ? rootWidth : parent.flex.getComputedWidth();
    const left = parent.rtl ? around - placed.left - width : placed.left;
    return { konva, box: { left, top: placed.top, width, height } };
  });
  for (const wrap of tree.wraps) {
    const { flex } = wrap;
    const size = { width: computed(flex, "width"), height: computed(flex, "height") };
    boxes.push(...arrange(wrap, size, hasDefiniteHeight(flex), tree.measured).boxes);
  }
  return boxes;
}

/** Write its computed box onto a node, and note what that wrote. `same`: the box of last time. */
function place(node: PlacedNode, same: boolean): void {
  const { konva } = node;
  writeBox(konva, node.box, same);
  const { attrs } = konva;
  if (same && node.wrote) {
    // The same box gives the same size. A shape can still have moved in its box.
    node.wrote.x = attrs.x;
    node.wrote.y = attrs.y;
  } else {
    node.wrote = { x: attrs.x, y: attrs.y, width: attrs.width, height: attrs.height };
  }
}

function writeBox(konva: Konva.Node, box: LayoutBox, same: boolean): void {
  if (isKMLayoutNode(konva)) {
    // Wrapper handles its own position/size/restyle (origin-corrected per shape).
    // It gets a copy: `box` may be used again, and the node may change it.
    if (same) placeAgain(konva, { ...box });
    else konva._kmPlace({ ...box });
    return;
  }

  // Raw Konva fallback. Origin-correct via getSelfRect so centered-origin
  // shapes (e.g. a bare Konva.Circle) land their bounding box at the slot;
  // top-left-origin nodes have selfRect.x === 0, so this is a no-op for them.
  // Containers (a plain Group) have no self rect: their origin is the slot.
  // Size first: a centred shape's offset depends on it.
  if (isKonvaText(konva)) {
    if (konva.attrs.wrap === undefined) konva.wrap("word");
    konva.width(box.width);
  } else {
    fitToBox(konva, () => {
      konva.width(box.width);
      konva.height(box.height);
    });
  }
  const r = konva instanceof Konva.Shape ? konva.getSelfRect() : { x: 0, y: 0 };
  konva.x(box.left - r.x);
  konva.y(box.top - r.y);
}
