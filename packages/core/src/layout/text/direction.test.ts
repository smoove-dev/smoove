import Konva from "konva";
import { describe, expect, it } from "vitest";
import { Composition, type HighlightConfig, Sequence, Text, type TextConfig } from "../../index.js";

// These run against whatever faces skia resolves on this machine, so nothing
// here asserts an absolute glyph width. Expected pixels come from the canvas's
// own bidi (one `fillText` of the whole line), expected positions from
// `measureText`.

const W = 700;
const H = 160;
const SIZE = 36;
const FONT = `normal normal ${SIZE}px Arial`;
const MIXED = "שלום world עולם (hi) 12!";
const ARABIC = "مرحبا بالعالم";

let n = 0;
function mount(config: TextConfig): { comp: Composition; text: Text } {
  n += 1;
  const comp = new Composition({
    id: `text-dir-${n}`,
    fps: 30,
    durationInFrames: 200,
    width: W,
    height: H,
  });
  const seq = new Sequence();
  comp.add(seq);
  const text = new Text({ fontSize: SIZE, fontFamily: "Arial", fill: "#000", ...config });
  seq.add(text);
  comp.setFrame(0);
  return { comp, text };
}

type Ctx = CanvasRenderingContext2D;

function alpha(canvas: HTMLCanvasElement): number[] {
  const data = (canvas.getContext("2d") as Ctx).getImageData(0, 0, W, H).data;
  const out: number[] = [];
  for (let i = 3; i < data.length; i += 4) out.push(data[i] ?? 0);
  return out;
}

const shot = (comp: Composition): number[] => alpha(comp.captureCanvas() as HTMLCanvasElement);

/** What a canvas paints when handed `draw`, at the baseline smoove uses for line one. */
function reference(draw: (ctx: Ctx, baseline: number) => void): number[] {
  const canvas = Konva.Util.createCanvasElement();
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d") as Ctx;
  ctx.font = FONT;
  ctx.textAlign = "left";
  const m = ctx.measureText("M");
  draw(ctx, (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2 + SIZE / 2);
  return alpha(canvas);
}

/** Share of ink that differs between two renders: 0 is identical, 2 is disjoint. */
function difference(a: number[], b: number[]): number {
  let off = 0;
  let ink = 0;
  for (let i = 0; i < a.length; i++) {
    off += Math.abs((a[i] ?? 0) - (b[i] ?? 0));
    ink += b[i] ?? 0;
  }
  expect(ink).toBeGreaterThan(0);
  return off / ink;
}

/** Leftmost and rightmost painted column. */
function inkSpan(px: number[]): [number, number] {
  let lo = W;
  let hi = -1;
  px.forEach((a, i) => {
    if (a < 40) return;
    lo = Math.min(lo, i % W);
    hi = Math.max(hi, i % W);
  });
  return [lo, hi];
}

function width(s: string): number {
  const ctx = Konva.Util.createCanvasElement().getContext("2d") as Ctx;
  ctx.font = FONT;
  return ctx.measureText(s).width;
}

const rects = (text: Text): Konva.Rect[] =>
  text.find((node: Konva.Node) => node instanceof Konva.Rect && node.visible()) as Konva.Rect[];

const range = (text: string, word: string): { start: number; end: number } => {
  const start = [...text.slice(0, text.indexOf(word))].length;
  return { start, end: start + [...word].length };
};

function marksFor(config: TextConfig, ...words: string[]): Konva.Rect[] {
  const highlights: HighlightConfig[] = words.map((w) => ({
    ...range(config.text, w),
    background: "#ff0",
  }));
  return rects(mount({ ...config, highlights }).text);
}

describe("Text direction: word order", () => {
  it.each([
    ["mixed Hebrew and English", MIXED],
    ["Hebrew", "שלום עולם, מה נשמע?"],
    ["Arabic", ARABIC],
    ["Arabic with digits", "السعر ١٢٣ ريال (USD 45)"],
    ["English", "Hello, world!"],
  ])("draws %s in the order a right-to-left canvas does", (_, s) => {
    const { comp } = mount({ text: s, direction: "rtl" });
    const want = reference((ctx, y) => {
      ctx.direction = "rtl";
      ctx.fillText(s, 0, y);
    });
    expect(difference(shot(comp), want)).toBeLessThan(0.05);
  });

  it("keeps a left-to-right base by default", () => {
    const { comp } = mount({ text: MIXED });
    const want = reference((ctx, y) => ctx.fillText(MIXED, 0, y));
    expect(difference(shot(comp), want)).toBeLessThan(0.05);
  });

  it("leaves left-to-right text pixel for pixel what Konva draws", () => {
    for (const extra of [{}, { letterSpacing: 3 }, { align: "justify" as const, width: 300 }]) {
      const s = "Wave AVA, office (12)!";
      const { comp } = mount({ text: s, ...extra });
      const canvas = Konva.Util.createCanvasElement();
      canvas.width = W;
      canvas.height = H;
      const stage = new Composition({
        id: `ref-${n}-${JSON.stringify(extra)}`,
        fps: 30,
        durationInFrames: 1,
        width: W,
        height: H,
      });
      const seq = new Sequence();
      stage.add(seq);
      seq.add(new Konva.Text({ text: s, fontSize: SIZE, fontFamily: "Arial", ...extra }));
      stage.setFrame(0);
      expect(shot(comp)).toEqual(shot(stage));
    }
  });

  it("treats an emoji as neutral, not as a left-to-right letter", () => {
    // As a neutral it leaves the number on its left; as a letter it would pull
    // "12" over to its right.
    const s = "שלום 😀 12";
    const [emoji] = marksFor({ text: s, direction: "rtl" }, "😀");
    const [num] = marksFor({ text: s, direction: "rtl" }, "12");
    expect(num?.x()).toBeLessThan(emoji?.x() ?? 0);
  });

  it("orders every wrapped line and paragraph on its own", () => {
    const { text } = mount({
      text: "שלום world\nabc עולם",
      direction: "rtl",
      highlights: [
        { start: 0, end: 4, background: "#f00" },
        { start: 5, end: 10, background: "#0f0" },
        { start: 11, end: 14, background: "#00f" },
        { start: 15, end: 19, background: "#ff0" },
      ],
    });
    const x = rects(text).map((r) => r.x());
    expect(x[0]).toBeGreaterThan(x[1] ?? 0);
    expect(x[2]).toBeGreaterThan(x[3] ?? 0);
  });

  it("applies when set after construction", () => {
    const { text } = mount({
      text: MIXED,
      highlights: [{ start: 0, end: 4, background: "#ff0" }],
    });
    expect(rects(text)[0]?.x()).toBeCloseTo(0, 1);
    text.setAttr("direction", "rtl");
    expect(rects(text)[0]?.x()).toBeCloseTo(text.width() - width("שלום"), 0);
  });
});

describe("Text direction: highlights", () => {
  it("covers the right words in a right-to-left line", () => {
    // Visual order, left to right: !12 (hi) עולם world שלום
    const m = marksFor({ text: MIXED, direction: "rtl" }, "שלום", "world", "עולם");
    const olam = width("!12 (hi) ");
    const world = olam + width("עולם ");
    const shalom = world + width("world ");
    expect(m).toHaveLength(3);
    expect(m[0]?.x()).toBeCloseTo(shalom, 0);
    expect(m[0]?.width()).toBeCloseTo(width("שלום"), 0);
    expect(m[1]?.x()).toBeCloseTo(world, 0);
    expect(m[1]?.width()).toBeCloseTo(width("world"), 0);
    expect(m[2]?.x()).toBeCloseTo(olam, 0);
  });

  it("covers the right letters inside a right-to-left word in left-to-right text", () => {
    const [m] = marksFor({ text: "say שלום now" }, "ש");
    expect(m?.x()).toBeCloseTo(width("say ") + width("לום"), 0);
    expect(m?.width()).toBeCloseTo(width("ש"), 0);
  });

  it("splits a range whose letters are not side by side", () => {
    const { text } = mount({
      text: "abc שלום",
      direction: "ltr",
      highlights: [{ start: 2, end: 6, background: "#ff0" }],
    });
    // "c " then the first two Hebrew letters, which sit at the far right.
    const m = rects(text);
    expect(m).toHaveLength(2);
    expect(m[0]?.x()).toBeCloseTo(width("ab"), 0);
    expect((m[1]?.x() ?? 0) + (m[1]?.width() ?? 0)).toBeCloseTo(width("abc שלום"), 0);
  });

  it("puts the start cap and padding on the right", () => {
    const { text } = mount({
      text: "שלום עולם",
      direction: "rtl",
      highlights: [
        {
          ...range("שלום עולם", "עולם"),
          background: "#ff0",
          cornerRadiusStart: 6,
          paddingStart: 5,
        },
      ],
    });
    const [m] = rects(text);
    expect(m?.cornerRadius()).toEqual([0, 6, 6, 0]);
    expect(m?.x()).toBeCloseTo(0, 0);
    expect(m?.width()).toBeCloseTo(width("עולם") + 5, 0);
  });

  it("sweeps from the right", () => {
    const { text } = mount({
      text: "שלום",
      direction: "rtl",
      highlights: [{ start: 0, end: 4, background: "#ff0", progress: 0.5 }],
    });
    const [m] = rects(text);
    expect(m?.x()).toBeCloseTo(width("שלום") / 2, 1);
    expect((m?.x() ?? 0) + (m?.width() ?? 0)).toBeCloseTo(width("שלום"), 1);
  });

  it("measures joined Arabic letters in their joined shape", () => {
    // Prefix widths go backwards here: "مرحب" ends in a wide final form that
    // the whole word does not have.
    const s = "مرحبا";
    const m = [...s].map(
      (_, i) =>
        rects(
          mount({
            text: s,
            direction: "rtl",
            highlights: [{ start: i, end: i + 1, background: "#ff0" }],
          }).text,
        )[0],
    );
    let right = width(s);
    for (const r of m) {
      expect(r?.width()).toBeGreaterThan(0);
      expect((r?.x() ?? 0) + (r?.width() ?? 0)).toBeCloseTo(right, 1);
      right = r?.x() ?? 0;
    }
    expect(right).toBeCloseTo(0, 1);
  });
});

describe("Text direction: typewriter", () => {
  it("reveals in reading order, each word where it ends up", () => {
    const { comp } = mount({
      text: MIXED,
      direction: "rtl",
      typewriter: { mode: "word", step: 1 },
    });
    const total = width(MIXED);
    const first = width("שלום ");
    comp.setFrame(0);
    let [lo, hi] = inkSpan(shot(comp));
    expect(lo).toBeGreaterThan(total - first - 1);
    expect(hi).toBeLessThanOrEqual(total + 1);
    comp.setFrame(1);
    [lo, hi] = inkSpan(shot(comp));
    expect(lo).toBeGreaterThan(total - width("שלום world ") - 1);
    expect(lo).toBeLessThan(total - first);
  });

  it("types an English word left to right inside a right-to-left line", () => {
    const { comp } = mount({ text: "שלום world", direction: "rtl", typewriter: { step: 1 } });
    comp.setFrame(5);
    const px = shot(comp);
    // Six characters in: the Hebrew word, the space, and "w" at the far left.
    const [lo] = inkSpan(px);
    expect(lo).toBeLessThan(width("w"));
    const gap = Math.round(width("wo") + 2);
    let painted = 0;
    for (let y = 0; y < H; y++) painted += px[y * W + gap] ?? 0;
    expect(painted).toBe(0);
  });

  it("puts the caret after the last typed letter, on its reading side", () => {
    const caretAt = (frame: number): number => {
      const { comp, text } = mount({
        text: "שלום world",
        direction: "rtl",
        typewriter: { step: 1, cursor: { width: 2, blink: false } },
      });
      comp.setFrame(frame);
      return rects(text)[0]?.x() ?? Number.NaN;
    };
    const total = width("שלום world");
    // One Hebrew letter in: just left of it.
    expect(caretAt(0)).toBeCloseTo(total - width("ש") - 2, 0);
    // "wo" typed: just right of the "o".
    expect(caretAt(6)).toBeCloseTo(width("wo"), 0);
  });

  it("starts the caret at the right edge", () => {
    const { text } = mount({
      text: "שלום",
      direction: "rtl",
      width: 400,
      typewriter: { step: 0.1, cursor: { width: 2, blink: false } },
    });
    expect(rects(text)[0]?.x()).toBeCloseTo(398, 0);
  });

  it("fades letters in at their final position", () => {
    const { comp } = mount({
      text: MIXED,
      direction: "rtl",
      typewriter: { step: 1, fade: { durationInFrames: 4 } },
    });
    comp.setFrame(3);
    const [lo, hi] = inkSpan(shot(comp));
    expect(lo).toBeGreaterThan(width(MIXED) - width("שלום") - 1);
    expect(hi).toBeLessThanOrEqual(width(MIXED) + 1);
  });
});

describe("Text direction: alignment", () => {
  const lineX = (config: Partial<TextConfig>): number =>
    mount({ text: "שלום", width: 400, ...config }).text.measure().lines?.[0]?.x ?? Number.NaN;

  it("defaults to the side the text starts on, and keeps explicit sides physical", () => {
    const w = width("שלום");
    expect(lineX({})).toBeCloseTo(0, 0);
    expect(lineX({ direction: "rtl" })).toBeCloseTo(400 - w, 0);
    expect(lineX({ direction: "rtl", align: "left" })).toBeCloseTo(0, 0);
    expect(lineX({ direction: "rtl", align: "right" })).toBeCloseTo(400 - w, 0);
    expect(lineX({ direction: "rtl", align: "center" })).toBeCloseTo((400 - w) / 2, 0);
  });

  it("justifies to both edges and starts the last line on the right", () => {
    const { comp, text } = mount({
      text: "שלום עולם וברוכים הבאים לכולם כאן",
      direction: "rtl",
      align: "justify",
      width: 330,
    });
    const lines = text.measure().lines ?? [];
    expect(lines.length).toBeGreaterThan(1);
    expect(lines[0]?.x).toBeCloseTo(0, 0);
    expect(lines[0]?.width).toBeCloseTo(330, 0);
    const last = lines.at(-1);
    expect((last?.x ?? 0) + (last?.width ?? 0)).toBeCloseTo(330, 0);
    const [lo, hi] = inkSpan(shot(comp));
    expect(lo).toBeLessThan(6);
    expect(hi).toBeGreaterThan(324);
  });
});

describe("Text direction: letter spacing", () => {
  it("spaces Hebrew letters without reversing them", () => {
    const s = "שלום";
    const { comp, text } = mount({ text: s, letterSpacing: 8 });
    const want = reference((ctx, y) => {
      let x = width(s) + 8 * 4;
      for (const c of s) {
        x -= width(c);
        ctx.fillText(c, x, y);
        x -= 8;
      }
    });
    expect(text.width()).toBeCloseTo(width(s) + 32, 0);
    expect(difference(shot(comp), want)).toBeLessThan(0.05);
  });

  it("keeps Arabic letters joined", () => {
    const s = "مرحبا";
    const { comp, text } = mount({ text: s, letterSpacing: 8 });
    expect(text.width()).toBeCloseTo(width(s), 0);
    const want = reference((ctx, y) => ctx.fillText(s, 0, y));
    expect(difference(shot(comp), want)).toBeLessThan(0.05);
  });
});
