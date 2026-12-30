import type { Composition } from "@smoove/core";

/**
 * The page's CSS that Chrome applies to text drawn on a canvas in the page. Konva
 * measures on a canvas outside the page, and renders have no page, so with these
 * the text would no longer fit what was measured.
 */
const TEXT_DEFAULTS = {
  "letter-spacing": "normal",
  "word-spacing": "normal",
  "font-feature-settings": "normal",
  "font-variation-settings": "normal",
  "font-variant": "normal",
  direction: "ltr",
};

/**
 * The element one composition is drawn in, scaled to fit the player. The player
 * has one for what is on screen, and a hidden one for each composition that a
 * playlist prepares.
 */
export class StageBox {
  private readonly _scaleEl: HTMLDivElement;
  private readonly _canvasEl: HTMLDivElement;
  // Last pixelRatio pushed onto the composition's layer canvases (0 = none yet).
  private _pixelRatio = 0;

  constructor(stage: HTMLElement) {
    const scale = document.createElement("div");
    scale.className = "smoove-player__scale";
    scale.style.cssText = "position:absolute;top:0;left:0;transform-origin:top left";
    const canvas = document.createElement("div");
    canvas.className = "smoove-player__canvas";
    canvas.style.cssText = "width:100%;height:100%";
    scale.appendChild(canvas);
    this._scaleEl = scale;
    this._canvasEl = canvas;
    this.attach(stage);
  }

  attach(stage: HTMLElement): void {
    stage.appendChild(this._scaleEl);
  }

  /** Hidden this way it still has a size, and takes no clicks. */
  set hidden(hidden: boolean) {
    this._scaleEl.style.visibility = hidden ? "hidden" : "";
  }

  mount(comp: Composition): void {
    this.clear();
    comp.setContainer(this._canvasEl);
    this._resetText();
    this._pixelRatio = 0;
  }

  /**
   * Keep the page's text CSS out of the composition. On the canvases too, because
   * a page rule for `*` or `div` beats what they inherit.
   */
  private _resetText(): void {
    for (const el of [this._canvasEl, ...this._canvasEl.querySelectorAll<HTMLElement>("*")]) {
      for (const [name, value] of Object.entries(TEXT_DEFAULTS)) {
        el.style.setProperty(name, value, "important");
      }
    }
  }

  /** Whether the composition is still here, and not in another player by now. */
  holds(comp: Composition): boolean {
    return comp.container() === this._canvasEl;
  }

  clear(): void {
    this._canvasEl.replaceChildren();
  }

  remove(): void {
    this._scaleEl.remove();
  }

  /**
   * Letterbox the composition into the player's size. Returns the scale, or null
   * when the player has no size.
   */
  layout(
    comp: Composition,
    boxW: number,
    boxH: number,
    maxPixelRatio: number,
  ): { scale: number; repainted: boolean } | null {
    const compW = comp.width() || 1;
    const compH = comp.height() || 1;
    if (boxW <= 0 || boxH <= 0) return null;
    const scale = Math.min(boxW / compW, boxH / compH);
    const offX = (boxW - compW * scale) / 2;
    const offY = (boxH - compH * scale) / 2;
    this._scaleEl.style.width = `${compW}px`;
    this._scaleEl.style.height = `${compH}px`;
    this._scaleEl.style.transform = `translate(${offX}px, ${offY}px) scale(${scale})`;
    return { scale, repainted: this._applyRenderScale(comp, scale, maxPixelRatio) };
  }

  /**
   * Match the composition's backing canvas resolution to how large it's actually
   * displayed, instead of always rendering at authored resolution × devicePixelRatio.
   *
   * A 1600×900 composition letterboxed into a 375px-wide phone was drawing a
   * 3200×1800 (5.76 MP) canvas every frame and letting CSS scale it down — ~18×
   * overdraw. Here the effective pixel ratio is `displayScale × dpr` (capped at
   * the device ratio, floored so it never goes pathologically blurry), so the
   * backing store tracks on-screen pixels. This is the single biggest win for
   * mobile frame rate; it also keeps oversized compositions from over-rendering.
   */
  private _applyRenderScale(comp: Composition, scale: number, maxPixelRatio: number): boolean {
    if (!Number.isFinite(scale) || scale <= 0) return false;
    const dpr = globalThis.devicePixelRatio || 1;
    const target = Math.max(0.5, Math.min(scale * dpr, maxPixelRatio));
    // Skip churn on sub-pixel resize deltas.
    if (Math.abs(target - this._pixelRatio) < 0.01) return false;
    this._pixelRatio = target;
    for (const layer of comp.getLayers()) {
      layer.getCanvas().setPixelRatio(target);
      // That resizes the canvas, which resets its context, so put the layer's
      // smoothing setting back.
      layer.getContext()._context.imageSmoothingEnabled = layer.imageSmoothingEnabled();
    }
    // Repaint the current frame at the new resolution (setPixelRatio cleared it).
    comp.refresh();
    return true;
  }
}
