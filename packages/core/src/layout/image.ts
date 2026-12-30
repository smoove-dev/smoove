import {
  MEASURE_MODE_AT_MOST,
  MEASURE_MODE_UNDEFINED,
  UNIT_PERCENT,
  UNIT_POINT,
} from "flexily/classic";
import { Image as KonvaImage } from "konva/lib/shapes/Image.js";
import { findClip, findComposition, findSequence } from "../engine/ancestry.js";
import { type Composition, getComposition } from "../engine/composition.js";
import { detectEnvironment } from "../engine/environment.js";
import {
  getDefaultImageLoader,
  type ImageCrossOrigin,
  type ImageLoader,
  type ImageLoadOptions,
  type LoadedImage,
} from "../engine/runtime-defaults.js";
import Konva from "../konva.js";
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
    /**
     * Whether `play()` waits for this image. Defaults to `true`. With `false`,
     * playback starts without it and it appears when it has loaded. Rendering
     * offline always waits for it.
     */
    waitForLoad?: boolean;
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
  "waitForLoad",
] as const;

function pickKonvaConfig(config: ImageConfig): Konva.GroupConfig {
  const out: Record<string, unknown> = { ...config };
  for (const k of IMG_KEYS) delete out[k];
  // width/height pass through untouched: `Sized` reads `%`/`"auto"` off them.
  out.cornerRadius = undefined;
  return out as Konva.GroupConfig;
}

/** One try to load a string `src`. */
type ImageLoad = {
  settled: boolean;
  /**
   * Resolves when the load succeeds or fails. Rejects only with the reason given
   * to `cancel`, so a frame that waits for the image isn't drawn without it.
   */
  done: Promise<void>;
  /** Without a reason, `done` resolves. */
  cancel: (reason?: Error) => void;
};

/**
 * Draw an image out of sight, so its first draw on screen doesn't drop a frame.
 * The browser decodes for the canvas when it draws; `img.decode()` doesn't help.
 * One pixel is enough if the image isn't scaled down, and nothing here reads
 * pixels, which would throw for an image without CORS.
 */
async function drawOnce(image: LoadedImage): Promise<void> {
  if (typeof createImageBitmap !== "function") return;
  try {
    const canvas = Konva.Util.createCanvasElement();
    canvas.width = 1;
    canvas.height = 1;
    canvas.getContext("2d")?.drawImage(image, 0, 0);
    // Resolves once the canvas is really drawn.
    (await createImageBitmap(canvas)).close();
  } catch {
    // It only makes the first draw faster.
  }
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
  /** Starts the load (string src only); null for element sources and once destroyed. */
  private _startLoad: (() => ImageLoad) | null = null;
  /** The last load, also once it settled; null before the first one and after a cancel. */
  private _load: ImageLoad | null = null;
  /** Stops waiting for an element that had no size yet. */
  private _stopWaiting: (() => void) | null = null;
  /** Resolves when an element that was still loading is done. */
  private _elementLoad: Promise<void> | null = null;
  private readonly _waitForLoad: boolean;
  /** Names the image in a warning. */
  private readonly _label: string;
  /** Whether playback waits, or has waited, for this image. */
  private _held = false;

  constructor(config: ImageConfig) {
    super(pickKonvaConfig(config));
    // Discovered by `Sequence._apply` so `_kmTick` runs at attach-time (when the
    // composition is reachable) to gate the async load during offline rendering.
    this.setAttr(TICK_MARK, true);

    this._img = new KonvaImage({ image: undefined, listening: false });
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
    this._waitForLoad = config.waitForLoad ?? true;
    const url = typeof config.src === "string" ? config.src : config.src?.src;
    this._label = `the image ${(url ?? "").slice(0, 200)}`; // a data URL can be huge

    if (typeof config.src === "string") {
      // Kick the load off eagerly (preserves preview timing). The promise is
      // captured so `_kmTick` can gate offline rendering on it via delayRender.
      const loader = config.loader ?? getDefaultImageLoader();
      const { src, crossOrigin } = config;
      this._startLoad = () => {
        const canceled = new AbortController();
        const { signal } = canceled;
        const options: ImageLoadOptions = {};
        if (crossOrigin !== undefined) options.crossOrigin = crossOrigin;
        if (detectEnvironment().isRendering) options.signal = signal;
        const loading = Object.keys(options).length === 0 ? loader(src) : loader(src, options);
        const loaded = loading
          .then((img) => {
            if (signal.aborted) return;
            this._source = img;
            this._img.image(img);
            this._kmOriginBoxChanged();
            this._layoutImage();
            this.getLayer()?.batchDraw();
          })
          .catch((err: unknown) => {
            if (!signal.aborted) console.error("[smoove] Image load failed:", err);
          });
        // The loader may ignore the signal, so don't leave it to the loader to stop.
        let stop: (reason?: Error) => void = () => {};
        const stopped = new Promise<void>((resolve, reject) => {
          stop = (reason) => (reason ? reject(reason) : resolve());
        });
        const load: ImageLoad = {
          settled: false,
          done: Promise.race([loaded, stopped]).then(() => {
            load.settled = true;
          }),
          cancel: (reason) => {
            stop(reason);
            canceled.abort();
          },
        };
        // Often no frame waits for the image when it is canceled.
        load.done.catch(() => {});
        return load;
      };
      this._load = this._startLoad();
    } else {
      const { src } = config;
      this._source = src;
      this._img.image(src);
      // An element may still be loading, with no size until it is done.
      if (src?.naturalWidth === 0 || src?.complete === false) {
        let done = () => {};
        const load = new Promise<void>((resolve) => (done = resolve));
        if (src.complete === false) this._elementLoad = load;
        const onLoad = () => {
          this._elementLoad = null;
          this._kmOriginBoxChanged();
          done();
        };
        src.addEventListener?.("error", done, { once: true });
        src.addEventListener?.("load", onLoad, { once: true });
        this._stopWaiting = () => {
          src.removeEventListener?.("load", onLoad);
          src.removeEventListener?.("error", done);
          done();
        };
      }
    }

    this._layoutImage();
  }

  /**
   * @internal — called by `Composition`, more than once: makes `play()` wait for
   * the image. A composition that already plays goes on.
   */
  _kmRegister(comp: Composition): void {
    if (this._held || !this._waitForLoad) return;
    if (comp.environment.isRendering || comp.isPlaying.get()) return;
    const load = this._load?.settled === false ? this._load.done : this._elementLoad;
    if (!load) return;
    this._held = true;
    const ready = load.then(() => (this._source ? drawOnce(this._source) : undefined));
    void comp.registerAsset(ready, { label: this._label, hidesScene: false });
  }

  /**
   * @internal — called by `Sequence` each tick while on-stage. During offline
   * rendering, registers a `delayRender` gate for each frame drawn while the image
   * loads, so `renderFrame` waits for it before the frame is captured. Starts the
   * load again after {@link _kmCancelLoad}. No-op in preview.
   */
  _kmTick(_localFrame: number): void {
    if (!this._startLoad || this._load?.settled) return;
    const stage = this.getStage();
    if (!stage) return;
    const comp = getComposition(stage);
    if (!comp?.environment.isRendering) return;
    this._load ??= this._startLoad();
    const handle = comp._kmDelayFrame("load image");
    this._load.done.then(
      () => comp.continueRender(handle),
      (error: unknown) => comp._kmFailRender(handle, error),
    );
  }

  /**
   * @internal — called when a render is aborted. Ends a load that still runs, and
   * fails the frames that wait for it. {@link _kmRestartLoad} or the next tick of an
   * offline render starts it again. A load that failed isn't tried again.
   */
  _kmCancelLoad(): void {
    if (!this._load || this._load.settled) return;
    this._load.cancel(new Error("[smoove] the image load was canceled"));
    this._load = null;
  }

  /**
   * @internal — called when a render starts. Starts a canceled load again, also of
   * an image that isn't on screen yet, so its size is known once it is.
   */
  _kmRestartLoad(): void {
    if (this._startLoad) this._load ??= this._startLoad();
  }

  /** Also ends a load that still runs. A frame that waits for it goes on without the image. */
  override destroy(): this {
    if (!this._load?.settled) this._load?.cancel();
    this._startLoad = null;
    this._stopWaiting?.();
    this._stopWaiting = null;
    return super.destroy();
  }

  /** @internal — called by `Sequence` when it goes out of range. */
  _kmDeactivate(): void {}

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
