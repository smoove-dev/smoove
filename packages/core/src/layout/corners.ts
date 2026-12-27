import type Konva from "konva";

/**
 * Rounded-corner geometry, shared by everything that paints a box: `Image`'s
 * clip, and `Block`'s background and border.
 */

/**
 * CSS's corner-overflow rule (CSS Backgrounds 3, section 5.5): when the two
 * radii sharing an edge sum to more than that edge, every radius scales by the
 * smallest ratio needed to fit. Scaling all four rather than only the offender
 * is what keeps the silhouette proportional, and it is why `cornerRadius: 9999`
 * on a square yields a disc instead of a squircle.
 *
 * @internal exported for testing.
 */
export function clampCorners(r: number[], w: number, h: number): number[] {
  const [tl = 0, tr = 0, br = 0, bl = 0] = r;
  const ratio = (edge: number, a: number, b: number): number =>
    a + b > 0 ? edge / (a + b) : Number.POSITIVE_INFINITY;
  const f = Math.min(1, ratio(w, tl, tr), ratio(w, bl, br), ratio(h, tl, bl), ratio(h, tr, br));
  return f < 1 ? [tl * f, tr * f, br * f, bl * f] : [tl, tr, br, bl];
}

/** `cornerRadius` in any of its accepted forms, as `[tl, tr, br, bl]`. */
export function normalizeCorners(c: number | number[]): number[] {
  if (typeof c === "number") return [c, c, c, c];
  if (c.length === 1) return [c[0] ?? 0, c[0] ?? 0, c[0] ?? 0, c[0] ?? 0];
  if (c.length === 2) return [c[0] ?? 0, c[1] ?? 0, c[0] ?? 0, c[1] ?? 0];
  return [c[0] ?? 0, c[1] ?? 0, c[2] ?? 0, c[3] ?? 0];
}

/** Trace a rounded rectangle. Leaves the path current — the caller fills or clips. */
export function roundRectPath(
  ctx: Konva.Context | CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number[],
): void {
  const [tl, tr, br, bl] = r;
  ctx.beginPath();
  ctx.moveTo(x + (tl ?? 0), y);
  ctx.lineTo(x + w - (tr ?? 0), y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + (tr ?? 0));
  ctx.lineTo(x + w, y + h - (br ?? 0));
  ctx.quadraticCurveTo(x + w, y + h, x + w - (br ?? 0), y + h);
  ctx.lineTo(x + (bl ?? 0), y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - (bl ?? 0));
  ctx.lineTo(x, y + (tl ?? 0));
  ctx.quadraticCurveTo(x, y, x + (tl ?? 0), y);
  ctx.closePath();
}

/**
 * The corners left after insetting each edge of a `w` by `h` box by its own
 * amount (`[top, right, bottom, left]`), as `[horizontal, vertical]` radii.
 * CSS's padding-box corners: each radius shrinks by the edges it runs into, so
 * uneven insets give an elliptical corner and an inset past the radius a square
 * one, and all of them scale down together if they outgrow the inset box.
 */
export function insetCorners(
  w: number,
  h: number,
  r: number[],
  inset: number[],
): [number, number][] {
  const [tl = 0, tr = 0, br = 0, bl = 0] = r;
  const [top = 0, right = 0, bottom = 0, left = 0] = inset;
  const corner = (rx: number, ry: number): [number, number] =>
    rx > 0 && ry > 0 ? [rx, ry] : [0, 0];
  const c = [
    corner(tl - left, tl - top),
    corner(tr - right, tr - top),
    corner(br - right, br - bottom),
    corner(bl - left, bl - bottom),
  ] as const;
  const iw = Math.max(0, w - left - right);
  const ih = Math.max(0, h - top - bottom);
  const f = Math.min(
    1,
    iw / (c[0][0] + c[1][0] || iw || 1),
    iw / (c[3][0] + c[2][0] || iw || 1),
    ih / (c[0][1] + c[3][1] || ih || 1),
    ih / (c[1][1] + c[2][1] || ih || 1),
  );
  return c.map(([rx, ry]) => [rx * f, ry * f]);
}

/**
 * Trace the rounded rectangle {@link insetCorners} describes: CSS's padding
 * box when the insets are the border widths. Adds to the current path, so the
 * caller begins it and can combine outlines.
 */
export function insetRoundRectPath(
  ctx: Konva.Context | CanvasRenderingContext2D,
  w: number,
  h: number,
  r: number[],
  inset: number[],
): void {
  const [top = 0, right = 0, bottom = 0, left = 0] = inset;
  const x1 = w - right;
  const y1 = h - bottom;
  if (x1 <= left || y1 <= top) {
    // Nothing inside: an empty rectangle, so a clip to it hides everything.
    ctx.rect(left, top, 0, 0);
    return;
  }
  const [tl = [0, 0], tr = [0, 0], br = [0, 0], bl = [0, 0]] = insetCorners(w, h, r, inset);
  const quarter = Math.PI / 2;
  const arc = (cx: number, cy: number, [rx, ry]: [number, number], turn: number): void => {
    // A square corner's centre is the corner itself.
    if (rx > 0) ctx.ellipse(cx, cy, rx, ry, 0, turn * quarter, (turn + 1) * quarter);
    else ctx.lineTo(cx, cy);
  };
  ctx.moveTo(left, top + tl[1]);
  arc(left + tl[0], top + tl[1], tl, 2);
  arc(x1 - tr[0], top + tr[1], tr, 3);
  arc(x1 - br[0], y1 - br[1], br, 0);
  arc(left + bl[0], y1 - bl[1], bl, 1);
  ctx.closePath();
}
