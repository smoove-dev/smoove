import {
  ALIGN_FLEX_END,
  ALIGN_FLEX_START,
  ALIGN_STRETCH,
  EDGE_BOTTOM,
  EDGE_LEFT,
  EDGE_RIGHT,
  EDGE_TOP,
  GUTTER_COLUMN,
  GUTTER_ROW,
  UNIT_PERCENT,
  UNIT_POINT,
} from "flexily/classic";
import type { FlexilyNode } from "./engine.js";
import { type Axis, isMainAxis, isSized, resolvedAlign, sizeOf } from "./percent.js";
import type { FlexProps } from "./types.js";

/**
 * The arithmetic of wrapping. `flex.ts` uses it to lay out each line as a
 * container of its own that doesn't wrap.
 *
 * flexily can wrap, but `flexily/classic` gets most of it wrong: the container
 * is one line tall, `justifyContent` shares out the space of all lines at once,
 * items align to the container instead of their line, and text counts as 0 tall.
 * So flexily never hears about `flexWrap`.
 */

/** How far past the end a line may reach, for float error. Chrome works in steps of this size. */
const SLACK = 1 / 64;

const EDGES = {
  width: [EDGE_LEFT, EDGE_RIGHT],
  height: [EDGE_TOP, EDGE_BOTTOM],
} as const;

export function isColumn(props: FlexProps): boolean {
  return (props.flexDirection ?? "row").startsWith("column");
}

export function isWrapping(props: FlexProps): boolean {
  return props.flexWrap === "wrap" || props.flexWrap === "wrap-reverse";
}

export function setSize(node: FlexilyNode, axis: Axis, value: number | undefined): void {
  if (axis === "width") {
    if (value === undefined) node.setWidthAuto();
    else node.setWidth(value);
  } else if (value === undefined) node.setHeightAuto();
  else node.setHeight(value);
}

/** The size flexily gave `node`. A `NaN` counts as 0. */
export function computed(node: FlexilyNode, axis: Axis): number {
  return (axis === "width" ? node.getComputedWidth() : node.getComputedHeight()) || 0;
}

export function margins(node: FlexilyNode, axis: Axis): number {
  const [start, end] = EDGES[axis];
  return node.getMargin(start).value + node.getMargin(end).value;
}

/** Padding and border together, both sides. */
export function insets(node: FlexilyNode, axis: Axis): number {
  const [start, end] = EDGES[axis];
  return insetAt(node, start) + insetAt(node, end);
}

function insetAt(node: FlexilyNode, edge: number): number {
  return node.getPadding(edge).value + node.getBorder(edge);
}

/** Move where `node`'s content starts on `axis`, and give the content `size`. */
export function setContentBox(node: FlexilyNode, axis: Axis, before: number, size: number): void {
  const [start] = EDGES[axis];
  node.setPadding(start, node.getPadding(start).value + before);
  setSize(node, axis, insets(node, axis) + size);
}

/**
 * The room `node` took up on `axis`, margins included. A size given in px or as
 * a share of `base` keeps the fraction flexily rounds off, or a long line of
 * such items would drift.
 */
export function outerSize(node: FlexilyNode, axis: Axis, base: number | undefined): number {
  const laidOut = computed(node, axis);
  const { unit, value } = sizeOf(node, axis);
  let exact = laidOut;
  if (unit === UNIT_POINT) exact = value;
  else if (unit === UNIT_PERCENT && base !== undefined) exact = (value * base) / 100;
  return (Math.abs(exact - laidOut) < 1 ? exact : laidOut) + margins(node, axis);
}

/** Split items into lines: how many go on each, given their sizes. */
export function breakLines(sizes: readonly number[], room: number, gap: number): number[] {
  const lines: number[] = [];
  let count = 0;
  let used = 0;
  for (const size of sizes) {
    if (count > 0 && used + gap + size > room + SLACK) {
      lines.push(count);
      count = 0;
      used = 0;
    }
    used += count > 0 ? gap + size : size;
    count += 1;
  }
  if (count > 0) lines.push(count);
  return lines;
}

/**
 * Where each line starts across the container, and how big it is. Lines share
 * what is left of `room` equally, as CSS does by default.
 */
export function placeLines(
  sizes: readonly number[],
  gap: number,
  room: number,
  reverse: boolean,
): { before: number; size: number }[] {
  const used = sizes.reduce((sum, size) => sum + size, 0) + gap * Math.max(0, sizes.length - 1);
  const extra = Math.max(0, room - used) / Math.max(1, sizes.length);
  let at = 0;
  return sizes.map((own) => {
    const size = own + extra;
    const before = reverse ? room - at - size : at;
    at += size + gap;
    return { before, size };
  });
}

/** In a `"wrap-reverse"` container, every line starts at its far side. */
export function flipAlign(node: FlexilyNode, parent: FlexilyNode, cross: Axis): void {
  const align = resolvedAlign(node, parent);
  if (align === ALIGN_FLEX_START) node.setAlignSelf(ALIGN_FLEX_END);
  else if (align === ALIGN_FLEX_END) node.setAlignSelf(ALIGN_FLEX_START);
  else if (align === ALIGN_STRETCH && sizeOf(node, cross).unit === UNIT_POINT) {
    // It has a size of its own, so there is nothing to stretch.
    node.setAlignSelf(ALIGN_FLEX_END);
  }
}

/** Size a percentage that has nothing to be a share of as its content. */
export function dropPercent(node: FlexilyNode, axis: Axis): void {
  setSize(node, axis, undefined);
  // `auto` would stretch across the line. A percentage never does.
  const parent = node.getParent();
  if (parent && resolvedAlign(node, parent) === ALIGN_STRETCH) node.setAlignSelf(ALIGN_FLEX_START);
}

/**
 * Nodes that can get smaller by wrapping what is in them, on one axis: a
 * wrapping container and everything it sits in.
 */
export type Shrinkable = ReadonlySet<FlexilyNode>;

/** For each container: how much its children stick out, and the size of those that give way. */
export type Squeezes = Map<FlexilyNode, { missing: number; giving: number }>;

/**
 * The most room there is for `node`, or `Infinity` when nothing limits it.
 *
 * A container that hugs its content takes its content's full length, because
 * flexily never cuts it back to what the container around it has. One that
 * wraps has to be cut back, or it would never wrap. Next to siblings, the
 * nodes in `shrinkable` give up the missing space in proportion to their size.
 *
 * `alone` is a container whose children each count as the only one. `squeezes`
 * keeps the sums over siblings, and is good for as long as nothing is laid out.
 */
export function roomFor(
  node: FlexilyNode,
  axis: Axis,
  shrinkable: Shrinkable,
  alone: FlexilyNode | null,
  squeezes: Squeezes,
): number {
  if (isSized(node, axis)) return computed(node, axis);
  const parent = node.getParent();
  if (!parent) return Number.POSITIVE_INFINITY;
  const main = isMainAxis(parent, axis);
  // Only a width is held to the space across its container.
  if (!main && axis === "height") return Number.POSITIVE_INFINITY;
  const inner = roomFor(parent, axis, shrinkable, alone, squeezes) - insets(parent, axis);
  if (!Number.isFinite(inner)) return Number.POSITIVE_INFINITY;
  if (!main || parent === alone) return inner - margins(node, axis);
  if (!shrinkable.has(node)) return Number.POSITIVE_INFINITY;

  let squeeze = squeezes.get(parent);
  if (!squeeze) {
    const count = parent.getChildCount();
    let used = parent.getGap(axis === "width" ? GUTTER_COLUMN : GUTTER_ROW) * (count - 1);
    let giving = 0;
    for (let i = 0; i < count; i++) {
      const child = parent.getChild(i) as FlexilyNode;
      used += computed(child, axis) + margins(child, axis);
      if (shrinkable.has(child)) giving += computed(child, axis);
    }
    squeeze = { missing: used - inner, giving };
    squeezes.set(parent, squeeze);
  }
  const { missing, giving } = squeeze;
  const own = computed(node, axis);
  return missing > 0 && giving > 0 ? own - (missing * own) / giving : Number.POSITIVE_INFINITY;
}
