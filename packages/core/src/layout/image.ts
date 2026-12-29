import {
  MEASURE_MODE_AT_MOST,
  MEASURE_MODE_UNDEFINED,
  UNIT_PERCENT,
  UNIT_POINT,
} from "flexily/classic";
import Konva from "konva";
import { findClip, findComposition, findSequence } from "../engine/ancestry.js";
import { getComposition } from "../engine/composition.js";
import {
  getDefaultImageLoader,
  type ImageCrossOrigin,
  type ImageLoader,
  type LoadedImage,
} from "../engine/runtime-defaults.js";
import { TICK_MARK } from "../markers.js";
import type { KMLayoutNode, LayoutBox } from "./contract.js";
import { clampCorners, normalizeCorners, roundRectPath } from "./corners.js";
import type { FlexilyNode } from "./flex/engine.js";
import { applySize } from "./flex/engine.js";
import type { FlexChildProps, SizeInput } from "./flex/types.js";
import { type Measurement, type MeasureOptions, measure as measureNode } from "./measure.js";
import type { OriginProps } from "./origin.js";
import { declaredHeight, declaredWidth, Sized } from "./size.js";

export type ObjectFit = "cover" | "contain" | "fill" | "none";
export type ObjectPosition =
  | "center"
  | "top"
  | "bottom"
  | "left"
  | "right"
  | "top left"
  | "top right"
  | "bottom left"
  | "bottom right";

export type ImageConfig = Omit<Konva.GroupConfig, "width" | "height"> &
  FlexChildProps &
  OriginProps & {
    width?: SizeInput;
    height?: SizeInput;
    src: HTMLImageElement | string;
    objectFit?: ObjectFit;
    objectPosition?: ObjectPosition;
    cornerRadius?: number | number[];
    /**
     * Inject an alternative image loader (e.g. a server/skia loader). Defaults
     * to the runtime default — the DOM `<img>` loader in the browser, or
     * whatever a server renderer registered via `setDefaultImageLoader`.
     */
    loader?: ImageLoader;
    /**
     * How the browser requests a string `src` from another origin. The default,
     * `"anonymous"`, needs the host to send `Access-Control-Allow-Origin`.
     * `"use-credentials"` also sends cookies. `null` loads the image without
     * CORS, as a plain `<img>` does, cookies included, but taints the canvas: the browser then
     * refuses to read its pixels, so pixel effects are skipped and
     * `toDataURL()` or `toBlob()` on a capture throws. Server rendering ignores
     * this, and so does an `src` that is already an element.
     */
    crossOrigin?: ImageCrossOrigin;
  };

const IMG_KEYS = [
  "src",
  "objectFit",
  "objectPosition",
  "flexGrow",
  "flexShrink",
  "flexBasis",
  "alignSelf",
  "margin",
  "loader",
  "crossOrigin",
] as const;

function pickKonvaConfig(config: ImageConfig): Konva.GroupConfig {
  const out: Record<string, unknown> = { ...config };
  for (const k of IMG_KEYS) delete out[k];
  // width/height pass through untouched: `Sized` reads `%`/`"auto"` off them.
  out.cornerRadius = undefined;
  return out as Konva.GroupConfig;
}

export class Image extends Sized(Konva.Group) implements KMLayoutNode {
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

  readonly _kmRole = "leaf" as const;
  private readonly _img: Konva.Image;
  private _source: LoadedImage | null = null;
  /** Pending load (string src only); null once resolved or for element sources. */
  private _loadPromise: Promise<void> | null = null;
  /** Guards the one-time render gate registered on first tick. */
  private _renderGated = false;
  /** Stops waiting for an element that had no size yet. */
  private _stopWaiting: (() => void) | null = null;

  constructor(config: ImageConfig) {
    super(pickKonvaConfig(config));
    // Discovered by `Sequence._apply` so `_kmTick` runs at attach-time (when the
    // composition is reachable) to gate the async load during offline rendering.
    this.setAttr(TICK_MARK, true);

    this._img = new Konva.Image({ image: undefined, listening: false });
    super.add(this._img);

    this.setAttrs({
      flexGrow: config.flexGrow,
      flexShrink: config.flexShrink,
      flexBasis: config.flexBasis,
      alignSelf: config.alignSelf,
      margin: config.margin,
      objectFit: config.objectFit ?? "cover",
      objectPosition: config.objectPosition ?? "center",
      cornerRadius: config.cornerRadius,
    });

    if (config.cornerRadius !== undefined) {
      const cr = normalizeCorners(config.cornerRadius);
      // Clamp here, not in normalizeCorners: the constructor runs before flex
      // has sized the node, so width/height are only known at draw time.
      this.clipFunc((ctx) => {
        const w = this.width();
        const h = this.height();
        roundRectPath(ctx, 0, 0, w, h, clampCorners(cr, w, h));
      });
    }

    this.on("widthChange heightChange", () => this._layoutImage());

    if (typeof config.src === "string") {
      // Kick the load off eagerly (preserves preview timing). The promise is
      // captured so `_kmTick` can gate offline rendering on it via delayRender.
      const loader = config.loader ?? getDefaultImageLoader();
      const { src, crossOrigin } = config;
      this._loadPromise = (crossOrigin === undefined ? loader(src) : loader(src, { crossOrigin }))
        .then((img) => {
          this._source = img;
          this._img.image(img);
          this._kmOriginBoxChanged();
          this._layoutImage();
          this.getLayer()?.batchDraw();
        })
        .catch((err: unknown) => {
          console.error("[smoove] Image load failed:", err);
        });
    } else {
      const { src } = config;
      this._source = src;
      this._img.image(src);
      // An element may still be loading, with no size until it is done.
      if (src?.naturalWidth === 0) {
        const onLoad = () => this._kmOriginBoxChanged();
        src.addEventListener?.("load", onLoad, { once: true });
        this._stopWaiting = () => src.removeEventListener?.("load", onLoad);
      }
    }

    this._layoutImage();
  }

  /**
   * @internal — called by `Sequence` each tick while on-stage. Once, during
   * offline rendering, registers a `delayRender` gate so `renderFrame` waits for
   * the image to finish loading before the frame is captured. No-op in preview.
   */
  _kmTick(_localFrame: number): void {
    if (this._renderGated || !this._loadPromise) return;
    const stage = this.getStage();
    if (!stage) return;
    const comp = getComposition(stage);
    if (!comp?.environment.isRendering) return;
    this._renderGated = true;
    const handle = comp.delayRender("load image");
    this._loadPromise.finally(() => comp.continueRender(handle));
  }

  /** @internal — called by `Sequence` when it goes out of range. */
  _kmDeactivate(): void {}

  /** The element belongs to the caller and may never load, so it must not keep this node. */
  override destroy(): this {
    this._stopWaiting?.();
    this._stopWaiting = null;
    return super.destroy();
  }

  /** @internal — {@link KMLayoutNode}: size from explicit width/height (cover/contain handle the rest). */
  _kmMeasure(node: FlexilyNode): void {
    const w = declaredWidth(this);
    const h = declaredHeight(this);
    // With neither size given, report the bitmap's intrinsic size, as the raw
    // `Konva.Image` fallback in `flex.ts` does. It goes in as a measured content
    // size, not a fixed width/height, so `flexGrow`, `flexBasis` and
    // `alignItems: "stretch"` can still resize it, the way CSS treats an image's
    // natural size as a starting point.
    if (w === undefined && h === undefined) this._kmMeasureNatural(node);
    else applySize(node, w, h);
  }

  /**
   * @internal — {@link KMLayoutNode}: size to the bitmap. A side that already
   * has a size scales the other one, so the image keeps its ratio.
   */
  _kmMeasureNatural(node: FlexilyNode): void {
    const src = this._source;
    if (!src || src.naturalWidth <= 0 || src.naturalHeight <= 0) return;
    const { naturalWidth, naturalHeight } = src;
    node.setMeasureFunc((availW, widthMode, availH, heightMode) => {
      // flexily quirk: from the flex-basis path the args are (main, main mode,
      // cross, cross mode). Only the cross side can have a size there, and the
      // third arg is the container's, not yet the percentage of it.
      const basis = widthMode === MEASURE_MODE_AT_MOST && heightMode === MEASURE_MODE_UNDEFINED;
      const known = ({ unit, value }: { unit: number; value: number }, own: number) => {
        if (unit === UNIT_POINT) return value;
        if (unit !== UNIT_PERCENT) return undefined;
        const px = basis ? (availH * value) / 100 : own;
        return Number.isFinite(px) ? px : undefined;
      };
      const width = known(node.getWidth(), availW);
      if (width !== undefined) return { width, height: (width * naturalHeight) / naturalWidth };
      const height = known(node.getHeight(), availH);
      if (height !== undefined) return { width: (height * naturalWidth) / naturalHeight, height };
      return { width: naturalWidth, height: naturalHeight };
    });
  }

  /** @internal — {@link KMLayoutNode}: the bitmap's size is all it measures from. */
  _kmLayoutInputs(note: (value: unknown) => void): void {
    note(this._source?.naturalWidth);
    note(this._source?.naturalHeight);
  }

  /** @internal — {@link KMLayoutNode}: write the computed box back + re-fit the bitmap. */
  _kmPlace(box: LayoutBox): void {
    this.x(box.left);
    this.y(box.top);
    this._kmBoxWidth(box.width);
    this._kmBoxHeight(box.height);
    this._layoutImage();
  }

  /** Measure this node's stage-space bounds — see {@link measureNode}. */
  measure(opts?: MeasureOptions): Measurement {
    return measureNode(this, opts);
  }

  /** @internal Without a full size the bitmap draws at its natural size, so measure that. */
  override _kmOriginBox(): { x: number; y: number; width: number; height: number } {
    const box = super._kmOriginBox();
    if (box.width > 0 && box.height > 0) return box;
    const { _img: img } = this;
    return { x: img.x(), y: img.y(), width: img.width(), height: img.height() };
  }

  /** @internal */
  _layoutImage(): void {
    // The laid-out box, read raw: this runs from size setters and write-back.
    const w = (this.attrs.width as number | undefined) ?? 0;
    const h = (this.attrs.height as number | undefined) ?? 0;
    if (w <= 0 || h <= 0) return;
    const src = this._source;
    const fit = (this.attrs.objectFit ?? "cover") as ObjectFit;
    const pos = (this.attrs.objectPosition ?? "center") as ObjectPosition;
    if (!src || src.naturalWidth === 0 || src.naturalHeight === 0) return;
    const nw = src.naturalWidth;
    const nh = src.naturalHeight;

    if (fit === "fill") {
      this._img.position({ x: 0, y: 0 });
      this._img.size({ width: w, height: h });
      this._img.crop({ x: 0, y: 0, width: nw, height: nh });
      return;
    }
    if (fit === "none") {
      const { x, y } = positionOffset(pos, w - nw, h - nh);
      this._img.position({ x, y });
      this._img.size({ width: nw, height: nh });
      this._img.crop({ x: 0, y: 0, width: nw, height: nh });
      return;
    }
    if (fit === "contain") {
      const scale = Math.min(w / nw, h / nh);
      const dw = nw * scale;
      const dh = nh * scale;
      const { x, y } = positionOffset(pos, w - dw, h - dh);
      this._img.position({ x, y });
      this._img.size({ width: dw, height: dh });
      this._img.crop({ x: 0, y: 0, width: nw, height: nh });
      return;
    }
    const scale = Math.max(w / nw, h / nh);
    const cropW = w / scale;
    const cropH = h / scale;
    const { x: cx, y: cy } = positionOffset(pos, nw - cropW, nh - cropH);
    this._img.position({ x: 0, y: 0 });
    this._img.size({ width: w, height: h });
    this._img.crop({ x: cx, y: cy, width: cropW, height: cropH });
  }
}

function positionOffset(
  pos: ObjectPosition,
  freeX: number,
  freeY: number,
): { x: number; y: number } {
  let fx = 0.5;
  let fy = 0.5;
  if (pos.includes("left")) fx = 0;
  else if (pos.includes("right")) fx = 1;
  if (pos.includes("top")) fy = 0;
  else if (pos.includes("bottom")) fy = 1;
  if (pos === "center") {
    fx = 0.5;
    fy = 0.5;
  }
  return { x: freeX * fx, y: freeY * fy };
}
