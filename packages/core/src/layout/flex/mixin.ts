import type { Node as FlexilyNode } from "flexily/classic";
import type Konva from "konva";
import {
  type AncestryMethods,
  findClip,
  findComposition,
  findSequence,
} from "../../engine/ancestry.js";
import { type KMLayoutNode, type LayoutBox, startInSlot } from "../contract.js";
import { type Measurement, type MeasureOptions, measure as measureNode } from "../measure.js";
import type { OriginProps } from "../origin.js";
import {
  declaredHeight,
  declaredWidth,
  fitToBox,
  Sized,
  type SizedApi,
  withOwnGeometry,
} from "../size.js";
import { applySize } from "./engine.js";
import type { FlexChildProps, SizeInput } from "./types.js";

/** Common shape-config shape: a Konva config plus flex-child props + size values. */
export type LeafConfig = FlexChildProps &
  OriginProps & {
    width?: SizeInput;
    height?: SizeInput;
  } & Record<string, unknown>;

// Keys stripped before handing the config to Konva. width/height stay: the
// `Sized` setters read px, `%` and `"auto"` off them, and only a px size
// reaches Konva's own setter (which, for radius/points shapes, maps it onto
// geometry — so no size leaves the radius alone).
const STRIP_KEYS = ["flexGrow", "flexShrink", "flexBasis", "alignSelf", "margin"] as const;

/**
 * Strip smoove-only keys into a plain Konva config. Mirrors the per-wrapper
 * `pickKonvaConfig` helpers in `block.ts`/`image.ts`/`video.ts` so leaf shapes
 * don't each re-implement it.
 */
export function pickLeafConfig(config: LeafConfig): Record<string, unknown> {
  const out: Record<string, unknown> = { ...config };
  for (const k of STRIP_KEYS) delete out[k];
  return out;
}

/** Record flex child props as attrs. */
export function applyLeafFlexAttrs(node: Konva.Node, config: LeafConfig): void {
  node.setAttrs({
    flexGrow: config.flexGrow,
    flexShrink: config.flexShrink,
    flexBasis: config.flexBasis,
    alignSelf: config.alignSelf,
    margin: config.margin,
  });
}

/**
 * Configure a leaf shape's flexily sizing: honor an explicit `px`/`%`
 * width/height, and when neither is given fall back to the shape's intrinsic
 * size (its `getSelfRect()` bounds — diameter for a circle, points-bbox for a
 * line, etc.) as a fixed basis. That is the size before any layout resized the
 * shape, so laying out again gives the same result. Using a fixed width/height
 * (rather than a flexily measure callback) keeps the size deterministic — a
 * measure callback isn't reliably consulted for these leaf nodes.
 */
export function leafMeasure(shape: Konva.Shape, node: FlexilyNode): void {
  const w = declaredWidth(shape);
  const h = declaredHeight(shape);
  if (w === undefined && h === undefined) {
    withOwnGeometry(shape, () => {
      const r = shape.getSelfRect();
      // An `Arc` at angle 0 is flat but not without a size, so it isn't stretched.
      if (r.width > 0 || shape.width() > 0) node.setWidth(Math.max(0, r.width));
      if (r.height > 0 || shape.height() > 0) node.setHeight(Math.max(0, r.height));
    });
    return;
  }
  applySize(node, w, h);
}

/**
 * Write the computed box back onto a leaf shape. Position is corrected for the
 * shape's origin via `getSelfRect()`: top-left-origin shapes (Rect) have
 * `selfRect.x === 0`, while centered-origin shapes (Circle, Ellipse, Ring,
 * Arc, Wedge, RegularPolygon, Star) have a negative offset, so this lands the
 * shape's *bounding box* at the flex slot. width/height are written through
 * Konva's setters; for radius/points-based shapes those derive geometry, so
 * `flexGrow`-driven stretch can distort them — give such shapes an explicit
 * size (or keep them un-stretched) for predictable results.
 */
export function leafPlace(shape: Konva.Shape, box: LayoutBox): void {
  // Size first: a centred shape's origin offset is half its laid-out size, and
  // `width()` may have just set a different (declared) size on it.
  const size = konvaSize(shape, box);
  fitToBox(shape, () => {
    (shape as Konva.Shape & SizedApi)._kmBoxWidth(size.width);
    (shape as Konva.Shape & SizedApi)._kmBoxHeight(size.height);
  });
  const r = shape.getSelfRect();
  // A circle in a wide slot keeps its height as its size, so it can be narrower.
  shape.x(box.left + startInSlot(shape, box.width, r.width) - r.x);
  shape.y(box.top - r.y);
}

/**
 * The size to give Konva for `shape` to fill `box`. The two differ for a shape
 * whose bounds aren't its diameter: a quarter `Arc` is measured as one radius
 * wide, but Konva takes its width as two. A declared size goes to Konva as it is.
 */
function konvaSize(shape: Konva.Shape, box: LayoutBox): { width: number; height: number } {
  if (declaredWidth(shape) !== undefined || declaredHeight(shape) !== undefined) return box;
  return withOwnGeometry(shape, () => {
    const width = shape.width();
    const height = shape.height();
    // A `Path` has no size of its own in Konva, so the box is all there is to report.
    if (width === 0 && height === 0) return box;
    const r = shape.getSelfRect();
    return {
      width: fitLength(width, r.width, box.width),
      height: fitLength(height, r.height, box.height),
    };
  });
}

/**
 * One side of {@link konvaSize}, from the shape's `own` size in Konva and its
 * `bounds`. A side that layout only rounded stays as it is.
 *
 * Otherwise it scales with the box, but doesn't grow past the box itself: the
 * bounds of a thin `Arc` are almost flat, and scaling those up would give it a
 * radius without limit.
 */
function fitLength(own: number, bounds: number, box: number): number {
  if (Math.abs(box - bounds) < 1) return own;
  // Props can come from JSON, so a radius may not be a usable number.
  if (!(own > 0 && Number.isFinite(own))) return box;
  const limit = Math.max(own, box);
  return bounds > 0 ? Math.min(own * (box / bounds), limit) : limit;
}

/**
 * The attribute both `width` and `height` of a shape write in Konva, for a shape
 * with one radius. The height is written last, so it decides.
 */
function radiusKey(shape: Konva.Shape): "radius" | "outerRadius" | undefined {
  if (declaredWidth(shape) !== undefined || declaredHeight(shape) !== undefined) return undefined;
  if ("radiusX" in shape) return undefined;
  if ("outerRadius" in shape) return "outerRadius";
  return "radius" in shape ? "radius" : undefined;
}

/** How wide `shape`, in its own geometry, is with another radius. */
function widthAt(shape: Konva.Shape, key: string, radius: number): number {
  const { attrs } = shape;
  shape.attrs = { ...attrs, [key]: radius };
  try {
    return shape.getSelfRect().width;
  } finally {
    shape.attrs = attrs;
  }
}

/**
 * Build a smoove leaf wrapper class over a concrete Konva shape. The
 * returned base implements {@link KMLayoutNode} (leaf role + measure + place)
 * and handles config stripping, so a shape wrapper is just:
 *
 * ```ts
 * export class Rect extends FlexShape<Konva.Rect, RectConfig>(Konva.Rect) {}
 * ```
 *
 * The `C` type parameter types the resulting constructor's config, so the
 * subclass needs no body.
 */
export function FlexShape<N extends Konva.Shape, C extends LeafConfig = LeafConfig>(
  // biome-ignore lint/suspicious/noExplicitAny: mixin base accepts any Konva shape constructor.
  Base: new (...args: any[]) => N,
): new (
  config: C,
) => N &
  SizedApi &
  KMLayoutNode &
  AncestryMethods & { measure(opts?: MeasureOptions): Measurement } {
  class Wrapped extends Sized(Base as unknown as new (config?: unknown) => Konva.Shape) {
    readonly _kmRole = "leaf" as const;
    constructor(config: LeafConfig = {}) {
      super(pickLeafConfig(config));
      applyLeafFlexAttrs(this, config);
    }
    _kmMeasure(node: FlexilyNode): void {
      leafMeasure(this, node);
    }
    _kmLayoutInputs(note: (value: unknown) => void): void {
      if (declaredWidth(this) !== undefined || declaredHeight(this) !== undefined) return;
      withOwnGeometry(this, () => {
        const r = this.getSelfRect();
        note(r.width);
        note(r.height);
        const key = radiusKey(this);
        if (!key) return;
        // The width grows evenly with the radius, so two points say all of
        // `_kmDrawnWidth` without listing what each shape's bounds depend on.
        const radius = this.attrs[key] ?? 0;
        note(radius);
        note(widthAt(this, key, radius + 1));
      });
    }
    _kmDrawnWidth(height: number): { own: number; drawn: number } | undefined {
      const key = radiusKey(this);
      if (!key) return undefined;
      const size = konvaSize(this, { left: 0, top: 0, width: 0, height });
      return withOwnGeometry(this, () => ({
        own: widthAt(this, key, this.attrs[key] ?? 0),
        drawn: widthAt(this, key, size.height / 2),
      }));
    }
    _kmPlace(box: LayoutBox): void {
      leafPlace(this, box);
    }
    /** Measure this node's stage-space bounds — see {@link measureNode}. */
    measure(opts?: MeasureOptions): Measurement {
      return measureNode(this, opts);
    }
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
  }
  return Wrapped as unknown as new (
    config: C,
  ) => N &
    SizedApi &
    KMLayoutNode &
    AncestryMethods & { measure(opts?: MeasureOptions): Measurement };
}
