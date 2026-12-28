import { DIRECTION_LTR, UNIT_PERCENT, UNIT_POINT } from "flexily/classic";
import Konva from "konva";
import { findClip, findComposition, findSequence } from "../../engine/ancestry.js";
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
  markLaidOut,
  Sized,
  type SizedApi,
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
} from "./engine.js";
import { type HeldPercents, holdPercents, layoutWithPercents } from "./percent.js";
import { layoutRecord, placeAgain, readInputs, takesPart } from "./record.js";
import type { EdgeValue, FlexChildProps, FlexConfig, FlexProps, SizeValue } from "./types.js";

const FLEX_KEYS = [
  "direction",
  "flexDirection",
  "justifyContent",
  "alignItems",
  "gap",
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
      gap: config.gap,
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
 * and {@link writeBack} flips its children's x coming out.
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
      group._kmBoxWidth(record.width);
      group._kmBoxHeight(record.height);
      for (const { konva, box } of boxes) place(konva, box, true);
      record.boxes = boxes;
      markLaidOut(group);
      return;
    }
    record.version += 1;

    const root = FlexilyNode.create();
    applyContainerProps(root, group.attrs as FlexProps, rtl);
    if (w !== undefined) root.setWidth(w);
    if (h !== undefined) root.setHeight(h);

    const pairs: Pair[] = [];
    buildChildren(group.getChildren(), pairs, {
      flex: root,
      attrs: group.attrs as FlexProps,
      rtl,
    });

    const nodes = pairs.map((pair) => pair.flex);
    layoutWithPercents(pairs, () =>
      layoutRowText(nodes, () => root.calculateLayout(w, h, DIRECTION_LTR)),
    );

    record.width = root.getComputedWidth();
    record.height = root.getComputedHeight();
    group._kmBoxWidth(record.width);
    group._kmBoxHeight(record.height);
    record.boxes = writeBack(pairs);
    root.freeRecursive();
  } finally {
    exitLayout();
  }
  markLaidOut(group);
}

type Pair = {
  konva: Konva.Node;
  flex: ReturnType<typeof FlexilyNode.create>;
  /** The containing flex node, its Konva attrs, and its direction. */
  parent: ParentRef;
  /** Percentages waiting for the parent's size. */
  held: HeldPercents;
};

type ParentRef = {
  flex: ReturnType<typeof FlexilyNode.create>;
  attrs: FlexProps & { borderSize?: EdgeValue };
  rtl: boolean;
};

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
  parent: ParentRef,
): void {
  // Skip the Block's own paint (background, border) and any hidden child (display:none semantics —
  // an invisible node takes no layout space, so staggered/toggled children don't
  // leave gaps).
  const laidOut = children.filter(takesPart);
  const parentIsColumn = (parent.attrs.flexDirection ?? "row").startsWith("column");
  const mirrored = mirrorHuggingReverse(parent.flex, parent.attrs, laidOut.length);
  laidOut.forEach((child, i) => {
    const node = FlexilyNode.create();
    parent.flex.insertChild(node, mirrored ? 0 : i);
    let held: HeldPercents = {};
    applyChildProps(node, child.attrs as FlexChildProps, parent.rtl);

    if (isKMLayoutNode(child)) {
      // smoove wrapper: it self-describes its layout via the contract.
      if (child._kmRole === "container") {
        const props = child.attrs as FlexProps;
        const own = ownDirection(child);
        const rtl = own ? own === "rtl" : parent.rtl;
        applyContainerProps(node, props, rtl);
        applySize(node, declaredWidth(child), declaredHeight(child));
        held = holdPercents(node, declaredWidth(child), declaredHeight(child));
        buildChildren((child as unknown as Konva.Container).getChildren(), pairs, {
          flex: node,
          attrs: props,
          rtl,
        });
      } else {
        child._kmMeasure?.(node, { parentIsColumn });
        held = holdPercents(node, declaredWidth(child), declaredHeight(child));
        if (held.width !== undefined || held.height !== undefined) child._kmMeasureNatural?.(node);
      }
    } else if (child instanceof Konva.Text) {
      // Raw Konva.Text (no wrapper): measure with wrap awareness.
      if (declaredWidth(child) === undefined && parentIsColumn) node.setWidthPercent(100);
      else applySize(node, declaredWidth(child), undefined);
      setTextMeasure(node, child, parentIsColumn);
    } else if (child instanceof Konva.Image) {
      // Raw Konva.Image (no wrapper): intrinsic size from the bitmap.
      applySize(node, declaredWidth(child), declaredHeight(child));
      if (declaredWidth(child) === undefined && declaredHeight(child) === undefined) {
        setImageMeasure(node, child);
      }
    } else {
      // Any other raw Konva node: size from numeric width/height attrs.
      const w = child.attrs.width;
      const h = child.attrs.height;
      if (typeof w === "number" && w > 0) node.setWidth(w);
      if (typeof h === "number" && h > 0) node.setHeight(h);
    }

    pairs.push({ konva: child, flex: node, parent, held });
  });
}

/**
 * flexily workaround: a `row-reverse`/`column-reverse` container with no main
 * size of its own computes `NaN`, because flexily places its children back from
 * an end it doesn't know yet. Lay it out forwards instead, with `justifyContent`
 * flipped. Returns whether the caller must insert the children in reverse.
 */
function mirrorHuggingReverse(node: FlexilyNode, props: FlexProps, childCount: number): boolean {
  const column = props.flexDirection === "column-reverse";
  if (!column && props.flexDirection !== "row-reverse") return false;
  const { unit } = column ? node.getHeight() : node.getWidth();
  if (unit === UNIT_POINT || unit === UNIT_PERCENT) return false;

  let justifyContent = props.justifyContent ?? "flex-start";
  if (justifyContent === "flex-start") justifyContent = "flex-end";
  else if (justifyContent === "flex-end") justifyContent = "flex-start";
  // One child has nothing to be spaced from, so it sits at the start: the far end.
  else if (justifyContent === "space-between" && childCount < 2) justifyContent = "flex-end";
  applyMainAxis(node, column ? "column" : "row", justifyContent);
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

/** Place every node, and return the box each one got. */
export function writeBack(pairs: Pair[]): { konva: Konva.Node; box: LayoutBox }[] {
  return pairs.map((pair) => {
    const { konva, flex } = pair;
    const width = flex.getComputedWidth();
    const height = flex.getComputedHeight();
    const placed = fixNaNCross(pair, flex.getComputedLeft(), flex.getComputedTop(), width, height);
    const { top } = placed;
    const left = pair.parent.rtl
      ? pair.parent.flex.getComputedWidth() - placed.left - width
      : placed.left;
    const box = { left, top, width, height };
    place(konva, box, false);
    return { konva, box };
  });
}

/** Write a computed box onto `konva`. `again`: the same box as last time. */
function place(konva: Konva.Node, box: LayoutBox, again: boolean): void {
  if (isKMLayoutNode(konva)) {
    // Wrapper handles its own position/size/restyle (origin-corrected per shape).
    // It gets a copy: `box` may be used again, and the node may change it.
    if (again) placeAgain(konva, { ...box });
    else konva._kmPlace({ ...box });
    return;
  }

  // Raw Konva fallback. Origin-correct via getSelfRect so centered-origin
  // shapes (e.g. a bare Konva.Circle) land their bounding box at the slot;
  // top-left-origin nodes have selfRect.x === 0, so this is a no-op for them.
  // Containers (a plain Group) have no self rect: their origin is the slot.
  const r = konva instanceof Konva.Shape ? konva.getSelfRect() : { x: 0, y: 0 };
  konva.x(box.left - r.x);
  konva.y(box.top - r.y);
  if (konva instanceof Konva.Text) {
    if (konva.attrs.wrap === undefined) konva.wrap("word");
    konva.width(box.width);
  } else {
    konva.width(box.width);
    konva.height(box.height);
  }
}
