import {
  ALIGN_AUTO,
  ALIGN_FLEX_START,
  ALIGN_STRETCH,
  FLEX_DIRECTION_COLUMN,
  FLEX_DIRECTION_COLUMN_REVERSE,
  UNIT_PERCENT,
  UNIT_POINT,
} from "flexily/classic";
import type { FlexilyNode } from "./engine.js";
import type { SizeValue } from "./types.js";

/**
 * Percentages in a container that hugs its content.
 *
 * flexily multiplies a percentage by the container's size, and a hugging
 * container has none yet, so it computes `NaN` or 0. CSS breaks the cycle in two
 * steps, and so does this: {@link holdPercents} sizes the child as `auto`, then
 * {@link layoutWithPercents} fixes the container at the size it came out and lays
 * out again with the percentage back in place.
 *
 * Widths always resolve that way. A height does only when something other than
 * its content decides the container's height; otherwise it stays `auto`.
 */

type Axis = "width" | "height";

/** The percentages taken off a node, per axis. */
export type HeldPercents = { width?: number; height?: number };

type Item = { flex: FlexilyNode; held: HeldPercents };

function sizeOf(node: FlexilyNode, axis: Axis): { value: number; unit: number } {
  return axis === "width" ? node.getWidth() : node.getHeight();
}

function setPercent(node: FlexilyNode, axis: Axis, value: number): void {
  if (axis === "width") node.setWidthPercent(value);
  else node.setHeightPercent(value);
}

function isMainAxis(parent: FlexilyNode, axis: Axis): boolean {
  const direction = parent.getFlexDirection();
  const column = direction === FLEX_DIRECTION_COLUMN || direction === FLEX_DIRECTION_COLUMN_REVERSE;
  return column === (axis === "height");
}

function isStretched(node: FlexilyNode, parent: FlexilyNode): boolean {
  const self = node.getAlignSelf();
  return (self === ALIGN_AUTO ? parent.getAlignItems() : self) === ALIGN_STRETCH;
}

/** Whether flexily knows `node`'s size on `axis` before it has looked at the content. */
function isSized(node: FlexilyNode, axis: Axis): boolean {
  const { unit } = sizeOf(node, axis);
  if (unit === UNIT_POINT || unit === UNIT_PERCENT) return true;
  const parent = node.getParent();
  if (!parent || isMainAxis(parent, axis)) return false;
  return isStretched(node, parent) && isSized(parent, axis);
}

/**
 * Whether CSS resolves percentages against `node`'s height. A row settles the
 * height of the items it stretches, and a column with a height settles that of
 * all its items.
 */
function hasDefiniteHeight(node: FlexilyNode): boolean {
  const { unit } = node.getHeight();
  if (unit === UNIT_POINT || unit === UNIT_PERCENT) return true;
  const parent = node.getParent();
  if (!parent) return false;
  return isMainAxis(parent, "height") ? hasDefiniteHeight(parent) : isStretched(node, parent);
}

function hold(node: FlexilyNode, axis: Axis, held: HeldPercents): void {
  const parent = node.getParent();
  const { unit, value } = sizeOf(node, axis);
  if (!parent || unit !== UNIT_PERCENT || isSized(parent, axis)) return;
  held[axis] = value;
  if (axis === "width") node.setWidthAuto();
  else node.setHeightAuto();
  // `auto` would stretch across the container. A percentage never does.
  if (!isMainAxis(parent, axis) && isStretched(node, parent)) node.setAlignSelf(ALIGN_FLEX_START);
}

/**
 * Turn the declared percentages `node` can't resolve yet into `auto`, and return them.
 * The node must already be in its parent, and its children not added yet.
 */
export function holdPercents(
  node: FlexilyNode,
  width: SizeValue | undefined,
  height: SizeValue | undefined,
): HeldPercents {
  const held: HeldPercents = {};
  if (width !== undefined) hold(node, "width", held);
  if (height !== undefined) hold(node, "height", held);
  return held;
}

/** Fix `node` at the size it was just laid out at. */
function pin(node: FlexilyNode, axis: Axis): void {
  if (axis === "width") node.setWidth(node.getComputedWidth());
  else node.setHeight(node.getComputedHeight());
  const parent = node.getParent();
  if (!parent || !isMainAxis(parent, axis)) return;
  // The size already counts any growing or shrinking.
  node.setFlexBasisAuto();
  node.setFlexGrow(0);
  node.setFlexShrink(0);
}

function hasAncestorIn(node: FlexilyNode, set: ReadonlySet<FlexilyNode>): boolean {
  for (let p = node.getParent(); p; p = p.getParent()) if (set.has(p)) return true;
  return false;
}

/** Put the held percentages of one axis back, outermost containers first. */
function resolveAxis(items: readonly Item[], axis: Axis, layout: () => void): void {
  let waiting = items.filter((item) => item.held[axis] !== undefined);
  while (waiting.length > 0) {
    const containers = new Set(waiting.map((item) => item.flex.getParent() as FlexilyNode));
    const ready = new Set([...containers].filter((c) => !hasAncestorIn(c, containers)));
    const resolved = new Set([...ready].filter((c) => axis === "width" || hasDefiniteHeight(c)));
    for (const container of resolved) pin(container, axis);
    waiting = waiting.filter(({ flex, held }) => {
      const container = flex.getParent() as FlexilyNode;
      if (resolved.has(container)) setPercent(flex, axis, held[axis] as number);
      return !ready.has(container);
    });
    if (resolved.size > 0) layout();
  }
}

/**
 * Text fills a column by way of a `100%` nobody asked for, which counts for
 * nothing while the column hugs. Where a percentage was held, the text has to
 * count like any other content, so hold its `100%` as well.
 */
function holdFilledText(items: readonly Item[]): void {
  const affected = new Set<FlexilyNode>();
  for (const { flex, held } of items) {
    if (held.width === undefined) continue;
    affected.add(flex);
    affected.add(flex.getParent() as FlexilyNode);
  }
  if (affected.size === 0) return;
  for (const { flex, held } of items) {
    const parent = flex.getParent() as FlexilyNode;
    if (affected.has(parent) || hasAncestorIn(parent, affected)) hold(flex, "width", held);
  }
}

/** Lay out, then resolve everything {@link holdPercents} held. */
export function layoutWithPercents(items: readonly Item[], layout: () => void): void {
  holdFilledText(items);
  layout();
  resolveAxis(items, "width", layout);
  resolveAxis(items, "height", layout);
}
