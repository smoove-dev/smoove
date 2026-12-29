import type { Node as FlexilyNode } from "flexily/classic";
import type Konva from "konva";
import type { TextDirection } from "./text/types.js";

/** A computed layout rectangle, in the parent's local coordinate space. */
export type LayoutBox = { left: number; top: number; width: number; height: number };

export function sameBox(a: LayoutBox, b: LayoutBox): boolean {
  return (
    Object.is(a.left, b.left) &&
    Object.is(a.top, b.top) &&
    Object.is(a.width, b.width) &&
    Object.is(a.height, b.height)
  );
}

/** Context handed to {@link KMLayoutNode._kmMeasure}. */
export type MeasureContext = { parentIsColumn: boolean };

/**
 * Per-rendered-line geometry in node-local space, produced by
 * {@link KMLayoutNode._kmMeasureLines}. `measure()` transforms these to stage
 * space.
 */
export type LocalMeasuredLine = {
  /** The line box: rendered width, one lineHeight tall. */
  rect: LayoutBox;
  /** Tight glyph ink rect (falls back to `rect` without canvas metrics). */
  ink: LayoutBox;
  /** Node-local y of the alphabetic baseline. */
  baseline: number;
  /** Char offsets into the displayed text. */
  range: { start: number; end: number };
};

/**
 * The open contract that lets the flex engine ({@link buildChildren} /
 * {@link collectBoxes} in `flex/flex.ts`) handle a node without an `instanceof`
 * switch. Any wrapper that implements it self-describes how it participates in
 * layout, so adding a new wrapped Konva element never requires editing the
 * engine.
 *
 * - **container** (Flex/Block): the engine recurses into its children and reads
 *   its flex-container attrs; it usually also exposes {@link _kmComputeLayout}.
 * - **leaf** (Image/Text/Video/shapes): the engine asks it to configure its own
 *   flexily sizing via {@link _kmMeasure}.
 *
 * After layout, every node gets {@link _kmPlace} to write the computed geometry
 * back (position, size, and any internal restyle).
 */
export interface KMLayoutNode {
  readonly _kmRole: "container" | "leaf";
  /** Leaf-only: configure this node's flexily size + intrinsic measure func. */
  _kmMeasure?(flexNode: FlexilyNode, ctx: MeasureContext): void;
  /**
   * Leaf-only: measure at the natural size, for a percentage that counts as
   * `auto`. A leaf without it counts as 0 there, as shapes do.
   */
  _kmMeasureNatural?(flexNode: FlexilyNode): void;
  /**
   * Leaf-only: call `note` with each value {@link _kmMeasure} and
   * {@link _kmMeasureNatural} depend on, in a fixed order. When none of them
   * changed, layout skips the leaf. `note` compares by identity, so pass what an
   * array or object holds, not the array. The declared width and height and the
   * flex attrs (`flexGrow`, `margin`, …) are read already. A leaf without this,
   * or one whose subclass overrides only the measuring, is laid out every frame.
   */
  _kmLayoutInputs?(note: (value: unknown) => void): void;
  /**
   * Leaf-only: for a node whose width follows from its height, the width it is
   * drawn at in a slot `height` high, and at its `own` height. Layout reads it
   * once the heights are settled and then makes room for that width.
   */
  _kmDrawnWidth?(height: number): { own: number; drawn: number } | undefined;
  /**
   * Write the computed box back onto the Konva node (+ internal relayout). The
   * box is the node's own copy, so changing it is fine.
   */
  _kmPlace(box: LayoutBox): void;
  /**
   * Same as {@link _kmPlace}, with the same box and inputs as last time, for a
   * node whose placing is slow. Without it, {@link _kmPlace} runs.
   */
  _kmPlaceAgain?(box: LayoutBox): void;
  /** Container-only: lay self out as a standalone flex root (called by Sequence). */
  _kmComputeLayout?(): void;
  /** Text-like leaves: per-rendered-line geometry for `measure()`. */
  _kmMeasureLines?(): LocalMeasuredLine[];
}

export function isKMLayoutNode(n: Konva.Node): n is Konva.Node & KMLayoutNode {
  return typeof (n as Partial<KMLayoutNode>)._kmPlace === "function";
}

/** A container that can lay itself out as a flex root (Flex/Block). */
export function isKMLayoutRoot(
  n: Konva.Node,
): n is Konva.Node & Required<Pick<KMLayoutNode, "_kmComputeLayout">> {
  return typeof (n as Partial<KMLayoutNode>)._kmComputeLayout === "function";
}

export function isKMContainer(n: Konva.Node | null): boolean {
  return n !== null && isKMLayoutNode(n) && n._kmRole === "container";
}

/** The `direction` a node sets itself. Anything but the two known values is unset. */
export function ownDirection(node: Konva.Node): TextDirection | undefined {
  const own = node.attrs.direction;
  return own === "rtl" || own === "ltr" ? own : undefined;
}

/**
 * The direction `node` lays out in: its own `direction`, else the nearest
 * Flex/Block's above it that sets one, at any depth and behind plain groups.
 */
export function resolveDirection(node: Konva.Node): TextDirection {
  for (let cur: Konva.Node | null = node; cur; cur = cur.getParent()) {
    const own = cur === node || isKMContainer(cur) ? ownDirection(cur) : undefined;
    if (own) return own;
  }
  return "ltr";
}

/**
 * Where content `width` wide starts in a slot `slot` wide that a Flex/Block
 * gave `node`: at the slot's start, which is its right side when the container
 * runs right to left. Negative when the content is wider than the slot.
 */
export function startInSlot(node: Konva.Node, slot: number, width: number): number {
  const parent = node.getParent();
  return parent && isKMContainer(parent) && resolveDirection(parent) === "rtl" ? slot - width : 0;
}

/**
 * A layout container nobody else lays out: its parent is not a Flex/Block
 * (a `Sequence`, a `Clip`, a plain `Group`, …). A container nested straight
 * in another container is part of that container's flex tree instead, while
 * one behind a plain `Group` is its own root, since a flex pass never
 * descends into a raw group.
 */
export function isIndependentLayoutRoot(
  n: Konva.Node,
): n is Konva.Node & Required<Pick<KMLayoutNode, "_kmComputeLayout">> {
  return isKMLayoutRoot(n) && !isKMContainer(n.getParent());
}

/**
 * The independent layout root whose pass places `node`: the nearest
 * container at or above it, then up through directly nested containers.
 * `null` when no layout places it.
 */
export function layoutRootOf(
  node: Konva.Node,
): (Konva.Node & Required<Pick<KMLayoutNode, "_kmComputeLayout">>) | null {
  let cur: Konva.Node | null = node;
  while (cur && !isKMContainer(cur)) cur = cur.getParent();
  if (!cur) return null;
  while (isKMContainer(cur.getParent())) cur = cur.getParent() as Konva.Node;
  return isKMLayoutRoot(cur) ? cur : null;
}
