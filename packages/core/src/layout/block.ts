import type { HitCanvas, SceneCanvas } from "konva/lib/Canvas.js";
import { Rect as KonvaRect } from "konva/lib/shapes/Rect.js";
import { findClip, findComposition, findSequence } from "../engine/ancestry.js";
import Konva from "../konva.js";
import type { KMLayoutNode, LayoutBox } from "./contract.js";
import {
  clampCorners,
  insetCorners,
  insetRoundRectPath,
  normalizeCorners,
  roundRectPath,
} from "./corners.js";
import { normalizeEdges } from "./flex/engine.js";
import { layoutRoot } from "./flex/flex.js";
import type { EdgeValue, FlexChildProps, FlexProps, SizeInput } from "./flex/types.js";
import { type Measurement, type MeasureOptions, measure as measureNode } from "./measure.js";
import type { OriginProps } from "./origin.js";
import { Sized } from "./size.js";

type DrawCanvas = SceneCanvas | HitCanvas;
type Matrix = [number, number, number, number, number, number];
type ClientRectConfig = NonNullable<Parameters<Konva.Group["getClientRect"]>[0]>;
type ClientRect = ReturnType<Konva.Group["getClientRect"]>;

export type EdgeColor =
  | string
  | [string, string]
  | [string, string, string, string]
  | { top?: string; right?: string; bottom?: string; left?: string };

export type GradientStop = [number, string];
export type GradientBackground = {
  gradient: {
    type: "linear" | "radial";
    stops: GradientStop[];
    angle?: number;
  };
};
export type BackgroundValue = string | GradientBackground;

export type ShadowProps = {
  color?: string;
  blur?: number;
  offsetX?: number;
  offsetY?: number;
  opacity?: number;
};

/** Whether children may paint outside the Block, as CSS `overflow` does. */
export type Overflow = "visible" | "hidden";

export type BlockConfig = Omit<Konva.GroupConfig, "width" | "height"> &
  FlexProps &
  FlexChildProps &
  OriginProps & {
    width?: SizeInput;
    height?: SizeInput;
    borderSize?: EdgeValue;
    borderColor?: EdgeColor;
    borderStyle?: "solid" | "dashed";
    shadow?: ShadowProps;
    background?: BackgroundValue;
    cornerRadius?: number | number[];
    /**
     * `"hidden"` clips children to the box inside the border, corners included.
     * The Block's own background, border and shadow are not clipped.
     * Default `"visible"`.
     */
    overflow?: Overflow;
  };

const BLOCK_KEYS = [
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
  "borderSize",
  "borderColor",
  "borderStyle",
  "shadow",
  "background",
  "overflow",
] as const;

function pickKonvaConfig(config: BlockConfig): Konva.GroupConfig {
  const out: Record<string, unknown> = { ...config };
  for (const k of BLOCK_KEYS) delete out[k];
  // width/height pass through untouched: `Sized` reads `%`/`"auto"` off them.
  out.cornerRadius = undefined;
  return out as Konva.GroupConfig;
}

/**
 * The Block's border, which also starts the `overflow` clip. It is always the
 * child right below the content, so a clip set once it has drawn covers the
 * content and nothing else. Konva draws every child, visible or not, so this
 * runs without a border too.
 */
class BorderShape extends Konva.Shape {
  _afterDraw?: (canvas: DrawCanvas, top?: Konva.Node) => void;

  override drawScene(can?: SceneCanvas, top?: Konva.Node, buffer?: SceneCanvas): this {
    super.drawScene(can, top, buffer);
    if (can) this._afterDraw?.(can, top);
    return this;
  }

  override drawHit(can?: HitCanvas, top?: Konva.Node, skipDragCheck?: boolean): this {
    super.drawHit(can, top, skipDragCheck);
    if (can) this._afterDraw?.(can, top);
    return this;
  }
}

export class Block extends Sized(Konva.Group) implements KMLayoutNode {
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
  private readonly _bg: Konva.Rect;
  /**
   * Border painter, uniform or per-edge — `_bg` never strokes. Hidden while
   * the Block has no border.
   */
  private readonly _border: BorderShape;

  constructor(config: BlockConfig) {
    super(pickKonvaConfig(config));

    this._bg = new KonvaRect({
      x: 0,
      y: 0,
      width: 0,
      height: 0,
      listening: false,
      cornerRadius: config.cornerRadius,
      sceneFunc: (ctx) => this._drawBackground(ctx),
    });
    this._bg.setAttr("__blockChrome", true);
    super.add(this._bg);

    this._border = new BorderShape({
      listening: false,
      sceneFunc: (ctx) => this._drawBorder(ctx),
    });
    this._border._afterDraw = (canvas, top) => this._clipContent(canvas, top);
    this._border.setAttr("__blockChrome", true);
    this._border.visible(false);
    super.add(this._border);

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
      borderSize: config.borderSize,
      borderColor: config.borderColor,
      borderStyle: config.borderStyle ?? "solid",
      shadow: config.shadow,
      background: config.background,
      cornerRadius: config.cornerRadius,
      overflow: config.overflow,
    });

    this.on("widthChange heightChange", () => this._layoutBackground());
    this._layoutBackground();
  }

  /**
   * Lay this Block out as a standalone Flexily root, sizing it to its children
   * (hug) or to its explicit width/height, then restyle the background. Called
   * by Sequence each frame for direct-child Blocks; nested Blocks are laid out
   * by their parent Flex instead.
   */
  computeLayout(): void {
    layoutRoot(this);
    this._layoutBackground();
  }

  /** @internal — {@link KMLayoutNode}: lay self out as a flex root (Sequence calls this). */
  _kmComputeLayout(): void {
    this.computeLayout();
  }

  /** @internal — {@link KMLayoutNode}: write the computed box back + restyle the background. */
  _kmPlace(box: LayoutBox): void {
    this.x(box.left);
    this.y(box.top);
    this._kmBoxWidth(box.width);
    this._kmBoxHeight(box.height);
    this._layoutBackground();
  }

  /** Measure this node's stage-space bounds — see {@link measureNode}. */
  measure(opts?: MeasureOptions): Measurement {
    return measureNode(this, opts);
  }

  /**
   * As Konva's, except that `overflow: "hidden"` leaves out what the children
   * paint past the box, so an effect on the Block is sized to what shows.
   */
  override getClientRect(config: ClientRectConfig = {}): ClientRect {
    if (!this._hidesOverflow()) return super.getClientRect(config);
    // `_bg` only takes a new size from layout, and reading a size runs any due.
    this.width();
    const { skipTransform, relativeTo, ...skips } = config;
    // The background covers the whole box and carries the shadow.
    const own = this._bg.getClientRect({ ...skips, relativeTo: this });
    return skipTransform ? own : this._transformedRect(own, relativeTo);
  }

  /**
   * As Konva's, less the background and border: the copy's constructor made its
   * own, and copies of this Block's would paint over them.
   */
  override clone(attrs?: Partial<BlockConfig>): this {
    const copy = Konva.Node.prototype.clone.call(this, attrs) as this;
    for (const child of this._content()) copy.add(child.clone());
    return copy;
  }

  /** The children you added: everything but the background and border. */
  private _content(): Konva.Node[] {
    return this.getChildren().filter((c) => !c.attrs.__blockChrome);
  }

  /** As Konva's, but the background and border stay: the Block still paints and clips. */
  override removeChildren(): this {
    for (const child of this._content()) child.remove();
    return this;
  }

  /** As Konva's, but the background and border stay: the Block still paints and clips. */
  override destroyChildren(): this {
    for (const child of this._content()) child.destroy();
    return this;
  }

  override destroy(): this {
    super.destroy();
    this._bg.destroy();
    this._border.destroy();
    return this;
  }

  private _hidesOverflow(): boolean {
    return this.attrs.overflow === "hidden";
  }

  /** @internal Konva's child loop, scoped so `_clipContent`'s clip ends with it. */
  override _drawChildren(
    method: string,
    canvas: DrawCanvas,
    top?: Konva.Node,
    buffer?: SceneCanvas,
  ): void {
    if (!this._hidesOverflow()) {
      super._drawChildren(method, canvas, top, buffer);
      return;
    }
    const ctx = canvas.getContext();
    ctx.save();
    super._drawChildren(method, canvas, top, buffer);
    ctx.restore();
  }

  /**
   * Clip what draws next to the padding box: inside the border, each corner
   * narrowed by the border beside it. A `clipFunc` on the Block would cut off
   * its shadow too, and take the slot of the user's own.
   */
  private _clipContent(canvas: DrawCanvas, top?: Konva.Node): void {
    if (!this._hidesOverflow()) return;
    const ctx = canvas.getContext();
    const w = this.width();
    const h = this.height();
    const radius = clampCorners(normalizeCorners(this.attrs.cornerRadius ?? 0), w, h);
    const edges = normalizeEdges(this.attrs.borderSize) ?? [0, 0, 0, 0];
    const transform = this.getAbsoluteTransform(top);
    ctx.transform(...(transform.getMatrix() as Matrix));
    ctx.beginPath();
    insetRoundRectPath(ctx, w, h, radius, edges);
    ctx.clip();
    ctx.transform(...(transform.copy().invert().getMatrix() as Matrix));
  }

  /** @internal */
  _layoutBackground(): void {
    // The laid-out box, read raw: this runs from size setters and layout
    // write-back, where a flushing `width()` would start another layout.
    const w = (this.attrs.width as number | undefined) ?? 0;
    const h = (this.attrs.height as number | undefined) ?? 0;
    this._bg.x(0);
    this._bg.y(0);
    this._bg.width(w);
    this._bg.height(h);

    applyBackground(this._bg, this.attrs.background as BackgroundValue | undefined, w, h);
    // The background rect never strokes: borders paint on `_border`, inside the
    // box, so a border can differ per edge and never overhangs its own bounds.
    this._bg.strokeWidth(0);
    this._bg.stroke("");
    this._bg.dashEnabled(false);
    applyShadow(this._bg, this.attrs.shadow as ShadowProps | undefined);
    this._bg.cornerRadius(this.attrs.cornerRadius ?? 0);

    const edges = normalizeEdges(this.attrs.borderSize);
    this._border.x(0);
    this._border.y(0);
    this._border.width(w);
    this._border.height(h);
    this._border.visible(!!edges && edges.some((e) => e > 0) && w > 0 && h > 0);

    // Bottom-most first, so the final order is background, border, content.
    this._border.moveToBottom();
    this._bg.moveToBottom();
  }

  /**
   * Konva's own rounded rect, except on a Block that hides its overflow. Konva
   * caps each corner at half the box where CSS doesn't, which would leave the
   * background showing outside the clip and the border.
   */
  private _drawBackground(ctx: Konva.Context): void {
    if (!this._hidesOverflow()) {
      this._bg._sceneFunc(ctx);
      return;
    }
    const w = this._bg.width();
    const h = this._bg.height();
    const radius = clampCorners(normalizeCorners(this.attrs.cornerRadius ?? 0), w, h);
    ctx.beginPath();
    insetRoundRectPath(ctx, w, h, radius, [0, 0, 0, 0]);
    ctx.fillStrokeShape(this._bg);
  }

  /**
   * @internal Paint the border inside the box, the way CSS does.
   *
   * A uniform border is one stroked rounded rect, inset by half its width so
   * the stroke (which canvas centres on the path) lands wholly inside — that
   * path also keeps dashes working. Edges that differ in width or colour are
   * painted instead as the four CSS trapezoids, joined along the line from each
   * outer corner to its inner corner and clipped to the rounded silhouette.
   *
   * A Block that hides its overflow goes through `_drawFittedBorder` instead:
   * these corners are close to CSS's but not on the clip's curve, and content
   * cut to that curve would leave a sliver of background beside them.
   */
  private _drawBorder(ctx: Konva.Context): void {
    const w = this.width();
    const h = this.height();
    const edges = normalizeEdges(this.attrs.borderSize);
    if (!edges || w <= 0 || h <= 0) return;
    const [top = 0, right = 0, bottom = 0, left = 0] = edges;
    const colors = normalizeEdgeColors(this.attrs.borderColor as EdgeColor | undefined);
    const radius = clampCorners(normalizeCorners(this.attrs.cornerRadius ?? 0), w, h);
    if (this._hidesOverflow()) {
      this._drawFittedBorder(ctx, w, h, radius, edges, colors);
      return;
    }
    const uniform =
      top === right &&
      right === bottom &&
      bottom === left &&
      colors[0] === colors[1] &&
      colors[1] === colors[2] &&
      colors[2] === colors[3];

    if (uniform) {
      if (top <= 0) return;
      const inset = top / 2;
      ctx.save();
      roundRectPath(
        ctx,
        inset,
        inset,
        w - top,
        h - top,
        radius.map((r) => Math.max(0, r - inset)),
      );
      ctx.setAttr("strokeStyle", colors[0]);
      ctx.setAttr("lineWidth", top);
      if (this.attrs.borderStyle === "dashed") {
        ctx.setLineDash([Math.max(2, top * 2), Math.max(2, top * 1.5)]);
      }
      ctx.stroke();
      ctx.restore();
      return;
    }

    ctx.save();
    roundRectPath(ctx, 0, 0, w, h, radius);
    ctx.clip();
    const fill = (points: number[][], color: string): void => {
      const [first, ...rest] = points;
      if (!first) return;
      ctx.beginPath();
      ctx.moveTo(first[0] ?? 0, first[1] ?? 0);
      for (const p of rest) ctx.lineTo(p[0] ?? 0, p[1] ?? 0);
      ctx.closePath();
      ctx.setAttr("fillStyle", color);
      ctx.fill();
    };
    if (top > 0) {
      fill(
        [
          [0, 0],
          [w, 0],
          [w - right, top],
          [left, top],
        ],
        colors[0] ?? "#000",
      );
    }
    if (right > 0) {
      fill(
        [
          [w, 0],
          [w, h],
          [w - right, h - bottom],
          [w - right, top],
        ],
        colors[1] ?? "#000",
      );
    }
    if (bottom > 0) {
      fill(
        [
          [w, h],
          [0, h],
          [left, h - bottom],
          [w - right, h - bottom],
        ],
        colors[2] ?? "#000",
      );
    }
    if (left > 0) {
      fill(
        [
          [0, h],
          [0, 0],
          [left, top],
          [left, h - bottom],
        ],
        colors[3] ?? "#000",
      );
    }
    ctx.restore();
  }

  /** The border as CSS shapes it: the ring between the box and `_clipContent`'s outline. */
  private _drawFittedBorder(
    ctx: Konva.Context,
    w: number,
    h: number,
    radius: number[],
    edges: [number, number, number, number],
    colors: [string, string, string, string],
  ): void {
    const [top, right, bottom, left] = edges;
    const painted = colors.filter((_, i) => (edges[i] ?? 0) > 0);
    const oneColor = painted.every((c) => c === painted[0]);
    ctx.save();
    ctx.beginPath();
    if (this.attrs.borderStyle === "dashed" && oneColor && edges.every((e) => e === top)) {
      insetRoundRectPath(ctx, w, h, radius, [top / 2, top / 2, top / 2, top / 2]);
      ctx.setAttr("strokeStyle", colors[0]);
      ctx.setAttr("lineWidth", top);
      ctx.setLineDash([Math.max(2, top * 2), Math.max(2, top * 1.5)]);
      ctx.stroke();
      ctx.restore();
      return;
    }
    insetRoundRectPath(ctx, w, h, radius, [0, 0, 0, 0]);
    insetRoundRectPath(ctx, w, h, radius, edges);
    ctx.clip("evenodd");
    if (oneColor) {
      ctx.setAttr("fillStyle", painted[0]);
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
      return;
    }
    // Each edge runs from its outer corners, through the padding corners, to
    // where that mitre line meets the inner curve.
    const corners = insetCorners(w, h, radius, edges);
    const mitre = (corner: number, x: number, y: number): [number, number] => {
      const [rx, ry] = corners[corner] ?? [0, 0];
      if (rx <= 0 || (x <= 0 && y <= 0)) return [x, y];
      const u = x / rx;
      const v = y / ry;
      const reach = 1 + (u + v - Math.sqrt(2 * u * v)) / (u * u + v * v);
      return [x * reach, y * reach];
    };
    const [tl, tr, br, bl] = [
      mitre(0, left, top),
      mitre(1, right, top),
      mitre(2, right, bottom),
      mitre(3, left, bottom),
    ] as const;
    const outer: [number, number][] = [
      [0, 0],
      [w, 0],
      [w, h],
      [0, h],
    ];
    const inner: [number, number][] = [
      tl,
      [w - tr[0], tr[1]],
      [w - br[0], h - br[1]],
      [bl[0], h - bl[1]],
    ];
    colors.forEach((color, i) => {
      if ((edges[i] ?? 0) <= 0) return;
      const next = (i + 1) % 4;
      ctx.beginPath();
      ctx.moveTo(...(outer[i] as [number, number]));
      ctx.lineTo(...(outer[next] as [number, number]));
      ctx.lineTo(...(inner[next] as [number, number]));
      ctx.lineTo(...(inner[i] as [number, number]));
      ctx.closePath();
      ctx.setAttr("fillStyle", color);
      ctx.fill();
    });
    ctx.restore();
  }

  /**
   * @internal Testing probe: the paint the background rect actually resolved
   * to, which is not readable from the `Block` node itself because painting
   * happens on an internal child.
   */
  _kmProbePaint():
    | { kind: "color"; color: string }
    | { kind: "gradient"; stops: (number | string)[] }
    | undefined {
    const stops =
      this._bg.fillLinearGradientColorStops() ?? this._bg.fillRadialGradientColorStops();
    if (stops && stops.length > 0) return { kind: "gradient", stops };
    const fill = this._bg.fill();
    return typeof fill === "string" && fill ? { kind: "color", color: fill } : undefined;
  }
}

function applyBackground(
  rect: Konva.Rect,
  bg: BackgroundValue | undefined,
  w: number,
  h: number,
): void {
  // Reset to a truly fill-less state. Konva's hasFill() treats an EMPTY stops
  // array as "has fill" (`!![]`), and a zero-stop gradient paints opaque black
  // under skia-canvas (transparent in browsers) — so clear the attrs to
  // undefined rather than [] or a background-less Block blacks out every
  // layer beneath it in server renders.
  rect.setAttrs({
    fill: undefined,
    fillLinearGradientColorStops: undefined,
    fillRadialGradientColorStops: undefined,
  });
  if (bg === undefined) return;
  if (typeof bg === "string") {
    rect.fill(bg);
    return;
  }
  const g = (bg as GradientBackground).gradient;
  if (!g) return;
  const stops: (number | string)[] = [];
  for (const [pos, color] of g.stops) {
    stops.push(pos, color);
  }
  if (g.type === "linear") {
    const angle = ((g.angle ?? 0) * Math.PI) / 180;
    const cx = w / 2;
    const cy = h / 2;
    const r = Math.max(w, h);
    const dx = (Math.cos(angle) * r) / 2;
    const dy = (Math.sin(angle) * r) / 2;
    rect.fillLinearGradientStartPoint({ x: cx - dx, y: cy - dy });
    rect.fillLinearGradientEndPoint({ x: cx + dx, y: cy + dy });
    rect.fillLinearGradientColorStops(stops);
  } else {
    rect.fillRadialGradientStartPoint({ x: w / 2, y: h / 2 });
    rect.fillRadialGradientEndPoint({ x: w / 2, y: h / 2 });
    rect.fillRadialGradientStartRadius(0);
    rect.fillRadialGradientEndRadius(Math.max(w, h) / 2);
    rect.fillRadialGradientColorStops(stops);
  }
}

/** `borderColor` in any of its accepted forms, as `[top, right, bottom, left]`. */
function normalizeEdgeColors(c: EdgeColor | undefined): [string, string, string, string] {
  const fallback = "#000";
  if (c === undefined) return [fallback, fallback, fallback, fallback];
  if (typeof c === "string") return [c, c, c, c];
  if (Array.isArray(c)) {
    if (c.length === 2) {
      const [v = fallback, hz = fallback] = c;
      return [v, hz, v, hz];
    }
    const [t = fallback, r = fallback, b = fallback, l = fallback] = c;
    return [t, r, b, l];
  }
  // The object form names edges directly; anything omitted falls back to the
  // first colour given, so `{ top: "#f00" }` reads as a red top on black.
  const first = c.top ?? c.right ?? c.bottom ?? c.left ?? fallback;
  return [c.top ?? first, c.right ?? first, c.bottom ?? first, c.left ?? first];
}

function applyShadow(rect: Konva.Rect, shadow: ShadowProps | undefined): void {
  if (!shadow) {
    rect.shadowEnabled(false);
    return;
  }
  rect.shadowEnabled(true);
  if (shadow.color !== undefined) rect.shadowColor(shadow.color);
  if (shadow.blur !== undefined) rect.shadowBlur(shadow.blur);
  if (shadow.offsetX !== undefined || shadow.offsetY !== undefined) {
    rect.shadowOffset({ x: shadow.offsetX ?? 0, y: shadow.offsetY ?? 0 });
  }
  if (shadow.opacity !== undefined) rect.shadowOpacity(shadow.opacity);
}
