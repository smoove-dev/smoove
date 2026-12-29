import type Konva from "konva";
import type { SizeValue } from "./flex/types.js";
import type { ObjectPosition } from "./image.js";

/**
 * The point a node scales, rotates and skews around: a side or corner of its
 * box, or `[x, y]` from the box's top left, in px or percent of its size.
 */
export type Origin = ObjectPosition | [x: SizeValue, y: SizeValue];

/** The `origin` config every smoove node takes. */
export type OriginProps = {
  /**
   * The point scale, rotation and skew turn around, as CSS `transform-origin`:
   * `"center"`, `"bottom right"`, or `[x, y]` from the box's top left, such as
   * `["50%", 20]`. It never moves a node that isn't scaled, rotated or skewed,
   * and it follows the node's size. Default: Konva's own point, the top left
   * for most nodes and the centre for round shapes, moved by `offset`.
   */
  origin?: Origin;
};

/** The `origin()` accessor {@link Originated} adds to a node. */
export interface OriginApi {
  /** The point set with `origin(v)`, or `undefined` for Konva's own. */
  origin(): Origin | undefined;
  /** Set the point scale and rotation turn around. `undefined` goes back to Konva's own. */
  origin(v: Origin | undefined): this;
  /** @internal The box `origin` is measured on, in the node's own space. */
  _kmOriginBox(): Box;
  /** @internal Call when that box changes without an attribute write on the node. */
  _kmOriginBoxChanged(): void;
}

type Box = { x: number; y: number; width: number; height: number };
type Fraction = { of: "size" | "px"; value: number };

const START: Fraction = { of: "size", value: 0 };
const MIDDLE: Fraction = { of: "size", value: 0.5 };
const END: Fraction = { of: "size", value: 1 };

const KEYWORDS: Record<ObjectPosition, [Fraction, Fraction]> = {
  center: [MIDDLE, MIDDLE],
  top: [MIDDLE, START],
  bottom: [MIDDLE, END],
  left: [START, MIDDLE],
  right: [END, MIDDLE],
  "top left": [START, START],
  "top right": [END, START],
  "bottom left": [START, END],
  "bottom right": [END, END],
};

function parsePart(v: unknown): Fraction | null {
  if (typeof v === "number" && Number.isFinite(v)) return { of: "px", value: v };
  if (typeof v !== "string" || !/^[-+]?(\d+(\.\d*)?|\.\d+)%$/.test(v)) return null;
  return { of: "size", value: Number.parseFloat(v) / 100 };
}

function parseOrigin(v: unknown): [Fraction, Fraction] {
  if (typeof v === "string" && Object.hasOwn(KEYWORDS, v)) return KEYWORDS[v as ObjectPosition];
  if (Array.isArray(v) && v.length === 2) {
    const x = parsePart(v[0]);
    const y = parsePart(v[1]);
    if (x && y) return [x, y];
  }
  const got = String(JSON.stringify(v));
  throw new Error(
    `origin: expected a side or corner such as "center" or "top left", or [x, y] in px or percent (got ${got.length > 60 ? `${got.slice(0, 60)}...` : got})`,
  );
}

let warnedNoSize = false;

/** A plain group has no size unless it is given one, so a share of it is a mistake. */
function warnNoSize(node: Konva.Node, parts: [Fraction, Fraction], box: Box): void {
  if (warnedNoSize) return;
  const [x, y] = parts;
  const lost =
    (x.of === "size" && x.value !== 0 && !box.width) ||
    (y.of === "size" && y.value !== 0 && !box.height);
  if (!lost) return;
  warnedNoSize = true;
  console.warn(
    `smoove: \`origin\` ${JSON.stringify(node.attrs.origin)} on a ${node.getClassName()} without a width and height is its top left corner. Give it a size, or an origin in px.`,
  );
}

// biome-ignore lint/suspicious/noExplicitAny: mixin constructors take any args.
type MixinCtor<T> = new (...args: any[]) => T;
// biome-ignore lint/suspicious/noExplicitAny: mixin base accepts any Konva node constructor.
type NodeCtor = abstract new (...args: any[]) => Konva.Node;

/**
 * Give a Konva node class `origin`.
 *
 * It lives in the node's transform and nowhere else. `x` and `y` keep meaning
 * where the node sits, so layout, which writes them, never has to know, and
 * drawing, hit-testing, client rects and `measure()` all read the transform.
 *
 * As with `Sized`, these run during `super()` in a subclass constructor, so
 * they touch only `this.attrs` and Konva's own fields.
 */
export function Originated<B extends NodeCtor>(Base: B): B & MixinCtor<OriginApi> {
  abstract class OriginNode extends Base {
    origin(...args: [] | [Origin | undefined]): unknown {
      if (args.length === 0) return this.attrs.origin;
      return this.setOrigin(args[0]);
    }

    /** What `setAttrs({ origin })`, `setAttr` and the constructor config call. */
    setOrigin(v: Origin | undefined): this {
      if (v !== undefined && v !== null) parseOrigin(v);
      this._setAttr("origin", v);
      return this;
    }

    /** @internal The box `origin` is measured on, in the node's own space. `Sized` has its own. */
    _kmOriginBox(parts: [Fraction, Fraction]): Box {
      const box = { x: 0, y: 0, width: this.attrs.width ?? 0, height: this.attrs.height ?? 0 };
      warnNoSize(this, parts, box);
      return box;
    }

    override _getTransform(): Konva.Transform {
      const t = super._getTransform();
      const { origin } = this.attrs;
      if (origin === undefined) return t;
      const parts = parseOrigin(origin);
      const box = this._kmOriginBox(parts);
      const at = (p: Fraction, start: number, size: number) =>
        start + (p.of === "px" ? p.value : p.value * size);
      const x = at(parts[0], box.x, box.width);
      const y = at(parts[1], box.y, box.height);
      // Keep the scale, rotation and skew, and pick the translation that leaves
      // (x, y) where it would be without them. `offset` still shifts the node.
      const m = t.m as [number, number, number, number, number, number];
      m[4] = this.x() - this.offsetX() + (1 - m[0]) * x - m[2] * y;
      m[5] = this.y() - this.offsetY() + (1 - m[3]) * y - m[1] * x;
      return t;
    }

    /** As Konva's, which takes the node's position for the point it turns around. */
    override getAbsolutePosition(top?: Konva.Node): Konva.Vector2d {
      if (this.attrs.origin === undefined) return super.getAbsolutePosition(top);
      const at = { x: this.x(), y: this.y() };
      const parent = this.getParent();
      if (!parent) return at;
      // Under a cached ancestor Konva's kept transform can be stale; naming a
      // top it never meets makes it multiply the whole chain out.
      let cached = false;
      for (let p: Konva.Node | null = parent; p; p = p.getParent()) cached ||= p.isCached();
      const whole = cached && !top ? (true as unknown as Konva.Node) : top;
      return parent.getAbsoluteTransform(whole).point(at);
    }

    // Konva drops a kept transform when `x`, `scale` and so on change. With an
    // origin it also depends on the size, which a shape can derive from any attr.
    override _setAttr(key: string | number, val: unknown): void {
      const before = this.attrs[key];
      super._setAttr(key as string, val as never);
      if (key !== "origin" && this.attrs.origin === undefined) return;
      if (before === val && typeof val !== "object") return;
      this._kmOriginBoxChanged();
    }

    /** @internal Drop the kept transforms that depend on the box. */
    _kmOriginBoxChanged(): void {
      this._clearCache("transform");
      this._clearSelfAndDescendantCache("absoluteTransform");
    }
  }
  return OriginNode as unknown as B & MixinCtor<OriginApi>;
}
