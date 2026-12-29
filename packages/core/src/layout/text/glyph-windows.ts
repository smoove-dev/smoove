import type { Context } from "konva/lib/Context.js";
import Konva from "../../konva.js";
import type { LineText } from "./line-text.js";

/** Part of a laid-out text, drawn again with its own opacity or color. */
export type GlyphWindow = {
  /** What to show, in the space of the text's parent. */
  rects: { x: number; y: number; width: number; height: number }[];
  /** The wrapped lines whose ink can reach the rects, `[from, to)`. */
  from: number;
  to: number;
  opacity: number;
  /** Drawn in this color instead of the text's own fill. */
  fill?: string;
};

/**
 * Draws parts of a {@link LineText} from the lines it already holds. A second
 * text node would have to wrap everything again for each part.
 *
 * Both inputs are attributes, so a change to them counts as one to the node's
 * content. A clone still draws from the same text: `Text.clone` points it at the
 * copied one.
 */
export class GlyphWindows extends Konva.Shape {
  constructor(config: { source: LineText } & Konva.ShapeConfig) {
    super({ windows: [], listening: false, ...config });
  }

  showWindows(windows: GlyphWindow[]): void {
    if (windows.length === 0 && this._windows().length === 0) return;
    this.setAttr("windows", windows);
  }

  _windows(): GlyphWindow[] {
    return this.attrs.windows as GlyphWindow[];
  }

  _source(): LineText {
    return this.attrs.source as LineText;
  }

  /** The whole text's box, like the text itself, or nothing when nothing shows. */
  override getSelfRect(): { x: number; y: number; width: number; height: number } {
    if (this._windows().length === 0) return { x: 0, y: 0, width: 0, height: 0 };
    const source = this._source();
    return { x: source.x(), y: source.y(), width: source.width(), height: source.height() };
  }

  _sceneFunc(context: Context): void {
    const source = this._source();
    const opacity = this.getAbsoluteOpacity();
    for (const w of this._windows()) {
      context.save();
      context.beginPath();
      for (const r of w.rects) context.rect(r.x, r.y, r.width, r.height);
      context.clip();
      context.translate(source.x(), source.y());
      context.setAttr("globalAlpha", opacity * w.opacity);
      source.drawLines(context, w.from, w.to, w.fill);
      context.restore();
    }
  }
}
