import {
  ALIGN_AUTO,
  ALIGN_FLEX_START,
  ALIGN_STRETCH,
  EDGE_BOTTOM,
  EDGE_LEFT,
  EDGE_RIGHT,
  EDGE_TOP,
  FLEX_DIRECTION_COLUMN,
  FLEX_DIRECTION_COLUMN_REVERSE,
  GUTTER_COLUMN,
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
 * {@link resolveWidths} fixes the container at the size it came out and lays
 * out again with the percentage back in place.
 *
 * Widths always resolve that way. A height does only when something other than
 * its content decides the container's height; otherwise it stays `auto`.
 *
 * An item that grows in a sized container is not hugging. A percentage in it is
 * a share of the size it grows to, and counts for nothing before that. That is
 * not CSS, which starts the item at the size of its content, but it lets text
 * wrap in the space there is. See {@link repairGrowing}.
 */

export type Axis = "width" | "height";

/** The percentages taken off a node, per axis. */
export type HeldPercents = { width?: number; height?: number };

type Item = { flex: FlexilyNode; held: HeldPercents };

export function sizeOf(node: FlexilyNode, axis: Axis): { value: number; unit: number } {
  return axis === "width" ? node.getWidth() : node.getHeight();
}

function setPercent(node: FlexilyNode, axis: Axis, value: number): void {
  if (axis === "width") node.setWidthPercent(value);
  else node.setHeightPercent(value);
}

export function isMainAxis(parent: FlexilyNode, axis: Axis): boolean {
  const direction = parent.getFlexDirection();
  const column = direction === FLEX_DIRECTION_COLUMN || direction === FLEX_DIRECTION_COLUMN_REVERSE;
  return column === (axis === "height");
}

/** How `node` lines up across `parent`: its own `alignSelf`, else the parent's `alignItems`. */
export function resolvedAlign(node: FlexilyNode, parent: FlexilyNode): number {
  const self = node.getAlignSelf();
  return self === ALIGN_AUTO ? parent.getAlignItems() : self;
}

function isStretched(node: FlexilyNode, parent: FlexilyNode): boolean {
  return resolvedAlign(node, parent) === ALIGN_STRETCH;
}

/** Whether flexily knows `node`'s size on `axis` before it has looked at the content. */
export function isSized(node: FlexilyNode, axis: Axis): boolean {
  const { unit } = sizeOf(node, axis);
  if (unit === UNIT_POINT || unit === UNIT_PERCENT) return true;
  const parent = node.getParent();
  if (!parent || isMainAxis(parent, axis)) return false;
  return isStretched(node, parent) && isSized(parent, axis);
}

/**
 * Whether `node` ends up with a size that doesn't come from its content: its
 * own, or a share of a sized container that it grows or stretches into.
 */
function fillsSized(node: FlexilyNode, axis: Axis): boolean {
  if (isSized(node, axis)) return true;
  const parent = node.getParent();
  if (!parent) return false;
  const fills = isMainAxis(parent, axis) ? node.getFlexGrow() > 0 : isStretched(node, parent);
  return fills && fillsSized(parent, axis);
}

/**
 * Whether CSS resolves percentages against `node`'s height. A row settles the
 * height of the items it stretches, and a column with a height settles that of
 * all its items.
 */
export function hasDefiniteHeight(node: FlexilyNode): boolean {
  const { unit } = node.getHeight();
  if (unit === UNIT_POINT || unit === UNIT_PERCENT) return true;
  const parent = node.getParent();
  if (!parent) return false;
  return isMainAxis(parent, "height") ? hasDefiniteHeight(parent) : isStretched(node, parent);
}

function hold(node: FlexilyNode, axis: Axis, held: HeldPercents): void {
  const parent = node.getParent();
  const { unit, value } = sizeOf(node, axis);
  if (!parent || unit !== UNIT_PERCENT || fillsSized(parent, axis)) return;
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

/** The width `node`'s children take up, with its padding and border, in fractions of a pixel. */
function contentWidth(node: FlexilyNode): number {
  const row = isMainAxis(node, "width");
  const count = node.getChildCount();
  let content = 0;
  for (let i = 0; i < count; i++) {
    const child = node.getChild(i) as FlexilyNode;
    const width =
      child.getComputedWidth() +
      child.getMargin(EDGE_LEFT).value +
      child.getMargin(EDGE_RIGHT).value;
    content = row ? content + width : Math.max(content, width);
  }
  if (row && count > 1) content += node.getGap(GUTTER_COLUMN) * (count - 1);
  for (const edge of [EDGE_LEFT, EDGE_RIGHT]) {
    content += node.getPadding(edge).value + node.getBorder(edge);
  }
  return content;
}

/**
 * The width `node` was just laid out at. flexily reports whole pixels, and a
 * row fixed at a rounded-down width has no room for its own text, so a width
 * that comes from the content keeps its fraction. The sliver on top covers the
 * float error of taking the padding off again.
 */
function laidOutWidth(node: FlexilyNode): number {
  const rounded = node.getComputedWidth();
  const content = contentWidth(node);
  if (Number.isInteger(content) || Math.abs(content - rounded) >= 1) return rounded;
  return content + 1e-6;
}

/** Fix `node` at the size it was just laid out at. */
export function pin(node: FlexilyNode, axis: Axis): void {
  if (axis === "width") node.setWidth(laidOutWidth(node));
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

/**
 * flexily workaround: a container that stretches or grows gets the right size, but
 * with a margin its content is laid out in a smaller one, with the margin taken off
 * twice. Fix such containers at the size they came to, outermost first. Only
 * for the lines of a wrapping container, which always have a height, where a
 * container that hugs its content has none and has no such trouble.
 */
export function pinFilled(items: readonly Item[], axis: Axis, layout: () => void): void {
  const [start, end] = axis === "width" ? [EDGE_LEFT, EDGE_RIGHT] : [EDGE_TOP, EDGE_BOTTOM];
  let waiting = items
    .map(({ flex }) => flex)
    .filter((flex) => {
      if (flex.getChildCount() === 0) return false;
      if (!flex.getMargin(start).value && !flex.getMargin(end).value) return false;
      const { unit } = sizeOf(flex, axis);
      if (unit === UNIT_POINT || unit === UNIT_PERCENT) return false;
      const grows = isMainAxis(flex.getParent() as FlexilyNode, axis) && flex.getFlexGrow() > 0;
      return grows || isSized(flex, axis);
    });
  while (waiting.length > 0) {
    const all = new Set(waiting);
    const ready = waiting.filter((flex) => !hasAncestorIn(flex, all));
    for (const flex of ready) pin(flex, axis);
    layout();
    waiting = waiting.filter((flex) => !ready.includes(flex));
  }
}

/**
 * An item that grows starts from the size of its content, and flexily gets
 * `NaN` for that when a percentage along the item comes before other children.
 * Where the last layout has such a `NaN`, measure the growing items with the
 * percentage at 0, hand flexily the result as their `flexBasis`, and lay out
 * again. Any other layout is right already and stays as it is.
 */
function repairGrowing(items: readonly Item[], axis: Axis, layout: () => void): void {
  const broken = items.some(({ flex }) =>
    Number.isNaN(axis === "width" ? flex.getComputedWidth() : flex.getComputedHeight()),
  );
  if (!broken) return;

  const percents = new Map<FlexilyNode, number>();
  const growing = new Map<FlexilyNode, { grow: number; shrink: number }>();
  for (const { flex } of items) {
    const parent = flex.getParent() as FlexilyNode;
    const { unit, value } = sizeOf(flex, axis);
    if (unit !== UNIT_PERCENT || !isMainAxis(parent, axis)) continue;
    if (isSized(parent, axis) || !fillsSized(parent, axis)) continue;
    percents.set(flex, value);
    for (let node = parent; !isSized(node, axis); node = node.getParent() as FlexilyNode) {
      if (!isMainAxis(node.getParent() as FlexilyNode, axis)) continue;
      const basis = node.getFlexBasis().unit;
      if (basis === UNIT_POINT || basis === UNIT_PERCENT) continue;
      growing.set(node, { grow: node.getFlexGrow(), shrink: node.getFlexShrink() });
    }
  }
  if (growing.size === 0) return;

  for (const flex of percents.keys()) {
    if (axis === "width") flex.setWidth(0);
    else flex.setHeight(0);
  }
  for (const node of growing.keys()) {
    node.setFlexGrow(0);
    node.setFlexShrink(0);
  }
  layout();
  for (const [node, { grow, shrink }] of growing) {
    node.setFlexBasis(axis === "width" ? node.getComputedWidth() : node.getComputedHeight());
    node.setFlexGrow(grow);
    node.setFlexShrink(shrink);
  }
  for (const [flex, value] of percents) setPercent(flex, axis, value);
  layout();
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
 * count like any other content, so hold its `100%` as well. In a line of a
 * wrapping container it has to count `everywhere`, since the items are kept at
 * the widths they are first measured at.
 */
export function holdFilledText(items: readonly Item[], everywhere: boolean): void {
  if (everywhere) {
    for (const { flex, held } of items) hold(flex, "width", held);
    return;
  }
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

/**
 * Resolve the widths {@link holdPercents} held, after a first `layout()`. The
 * heights go last, since they depend on the widths.
 */
export function resolveWidths(items: readonly Item[], layout: () => void): void {
  repairGrowing(items, "width", layout);
  resolveAxis(items, "width", layout);
}

export function resolveHeights(items: readonly Item[], layout: () => void): void {
  repairGrowing(items, "height", layout);
  resolveAxis(items, "height", layout);
}
