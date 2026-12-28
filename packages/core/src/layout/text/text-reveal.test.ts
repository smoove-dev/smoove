import Konva from "konva";
import { afterEach, describe, expect, it, vi } from "vitest";
import { contentVersion } from "../../effects/dirty.js";
import {
  Composition,
  Flex,
  type HighlightConfig,
  Sequence,
  Text,
  type TextConfig,
} from "../../index.js";
import { dump } from "../../test/random-scene.js";
import type { GlyphWindow } from "./glyph-windows.js";
import { LineText } from "./line-text.js";

const LONG =
  "I have used it every day for three months and it still looks new. The fabric is soft, the stitching is solid, and it washes well.";
const MIXED = "שלום עולם, this is English בתוך משפט אחד ארוך 123 ועוד";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

let n = 0;
function mount(config: Partial<TextConfig>, inFlex = false) {
  n += 1;
  const comp = new Composition({
    id: `text-reveal-${n}`,
    fps: 60,
    durationInFrames: 200,
    width: 640,
    height: 400,
  });
  const seq = new Sequence();
  const text = new Text({
    text: LONG,
    width: 500,
    fontSize: 30,
    lineHeight: 1.4,
    fill: "#000",
    ...config,
  });
  if (inFlex) {
    const flex = new Flex({ width: 600, flexDirection: "column" });
    flex.add(text);
    seq.add(flex);
  } else {
    seq.add(text);
  }
  comp.add(seq);
  comp.setFrame(0);
  return { comp, seq, text };
}

function pixels({ comp, seq }: { comp: Composition; seq: Sequence }, frame: number): Buffer {
  comp.setFrame(frame);
  seq.draw();
  const canvas = seq.getCanvas()._canvas;
  const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
  return Buffer.from(ctx.getImageData(0, 0, canvas.width, canvas.height).data);
}

/** Every glyph window a Text draws: recolored highlights, then fading words. */
const windows = (text: Text): GlyphWindow[] =>
  text.find((node: Konva.Node) => node.attrs.windows).flatMap((node) => node.attrs.windows);

const marks = (text: Text) => text.find<Konva.Rect>("Rect");
const swept = (text: Text) => marks(text).reduce((sum, m) => sum + m.width(), 0);

describe("a typing Text works from one layout", () => {
  const cases: Record<string, [Partial<TextConfig>, boolean?]> = {
    "word mode": [{ typewriter: { mode: "word", durationInFrames: 60, fade: true } }],
    "letter mode": [{ typewriter: { durationInFrames: 60, fade: { durationInFrames: 9 } } }],
    "fitted text": [
      {
        height: 90,
        fitText: { min: 10, max: 60 },
        typewriter: { durationInFrames: 60, fade: true },
      },
    ],
    "cut text": [{ maxLines: 2, typewriter: { durationInFrames: 60, fade: true } }],
    "text that hugs its width": [
      { width: undefined, typewriter: { durationInFrames: 60, fade: true } },
    ],
    "a box that grows": [
      {
        width: undefined,
        typewriter: { durationInFrames: 60, fade: true, reserveHeight: false },
      },
      true,
    ],
    "right-to-left text": [
      { text: MIXED, direction: "rtl", typewriter: { durationInFrames: 60, fade: true } },
    ],
  };

  it.each(Object.entries(cases))("never copies or wraps the text again: %s", (_, [
    config,
    flex,
  ]) => {
    const hl: HighlightConfig = { start: 2, end: 40, background: "#ff0", color: "#f00" };
    const { comp, seq, text } = mount({ ...config, highlights: [hl] }, flex);
    // The size a first layout pins is what the next one starts from.
    comp.setFrame(1);
    const wraps = vi.spyOn(LineText.prototype, "_setTextData");
    let faded = 0;
    for (let f = 2; f <= 100; f++) {
      hl.progress = f / 100;
      comp.setFrame(f);
      seq.draw();
      expect(text.find("Text")).toHaveLength(1);
      faded += windows(text).filter((w) => w.opacity < 1).length;
    }
    expect(faded).toBeGreaterThan(0);
    expect(wraps).not.toHaveBeenCalled();
  });

  it("measures and changes nothing once it has finished", () => {
    for (const flex of [false, true]) {
      const highlights = [{ start: 2, end: 40, background: "#ff0", color: "#f00" }];
      const typewriter = { durationInFrames: 30, fade: true, cursor: { blink: false } };
      const { comp, text } = mount({ highlights, typewriter }, flex);
      comp.setFrame(40);
      const measured = vi.spyOn(Konva.Text.prototype, "measureSize");
      const version = contentVersion(text);
      for (let f = 41; f < 80; f++) comp.setFrame(f);
      expect(measured).not.toHaveBeenCalled();
      expect(contentVersion(text)).toBe(version);
      measured.mockRestore();
    }
  });

  it("shows the same frame wherever the playhead came from", () => {
    for (const mode of ["word", "letter"] as const) {
      const config: Partial<TextConfig> = {
        typewriter: { mode, durationInFrames: 50, fade: true, cursor: true },
      };
      const played = mount(config);
      for (const f of [90, 30, 55, 12, 13, 0, 47]) {
        expect(pixels(played, f).equals(pixels(mount(config), f))).toBe(true);
      }
    }
  });
});

describe("a typing Text wraps again when it has to", () => {
  const inner = (t: Text) => t.findOne("Text") as Konva.Text;
  const typewriter = { mode: "word", durationInFrames: 60, fade: true } as const;
  const changes: Record<string, [Partial<TextConfig>, (t: Text) => void]> = {
    setText: [{}, (t) => t.setText("something else, long enough to wrap onto a second line")],
    setFontSize: [{}, (t) => t.setFontSize(41)],
    "setFontSize under fitText": [
      { height: 90, fitText: { min: 10, max: 60 } },
      (t) => t.setFontSize(30),
    ],
    "the fit edited in place": [
      { height: 90, fitText: { min: 10, max: 60 } },
      (t) => {
        t.attrs.fitText.max = 14;
      },
    ],
    width: [{}, (t) => t.width(300)],
    maxLines: [{}, (t) => t.setAttr("maxLines", 2)],
    direction: [{}, (t) => t.setAttr("direction", "rtl")],
    align: [{}, (t) => t.setAttr("align", "right")],
    "letterSpacing on the glyphs": [{}, (t) => inner(t).letterSpacing(4)],
    "fontFamily on the glyphs": [{}, (t) => inner(t).fontFamily("monospace")],
  };

  it.each(Object.entries(changes))("after %s", (_, [config, change]) => {
    const early = mount({ ...config, typewriter });
    early.comp.setFrame(20);
    const before = dump(early.text);
    change(early.text);
    early.comp.setFrame(31);
    const late = mount({ ...config, typewriter });
    change(late.text);
    late.comp.setFrame(20);
    late.comp.setFrame(31);
    expect(dump(early.text)).toBe(dump(late.text));
    expect(dump(early.text)).not.toBe(before);
  });

  it("when a face loads and no event says so", () => {
    const face = { status: "unloaded" };
    const { comp } = mount({ typewriter });
    vi.stubGlobal("document", { fonts: new Set([face]) });
    comp.setFrame(1);
    const wraps = vi.spyOn(LineText.prototype, "_setTextData");
    comp.setFrame(2);
    expect(wraps).not.toHaveBeenCalled();
    face.status = "loaded";
    comp.setFrame(3);
    expect(wraps).toHaveBeenCalled();
  });

  it("redraws fading words in a new fill without wrapping", () => {
    const { comp, seq, text } = mount({ typewriter });
    comp.setFrame(20);
    const wraps = vi.spyOn(LineText.prototype, "_setTextData");
    text.setFill("#f00");
    const got = pixels({ comp, seq }, 20);
    expect(wraps).not.toHaveBeenCalled();
    expect(got.equals(pixels(mount({ typewriter, fill: "#f00" }), 20))).toBe(true);
  });
});

describe("fading words", () => {
  it("fade as one, however many pieces a line splits them into", () => {
    // One word to the reveal, three runs to the line: Hebrew, Latin, Hebrew.
    const { comp, text } = mount({
      text: "אבגabcדהו סוף",
      typewriter: { mode: "word", step: 0.1, fade: { durationInFrames: 8 } },
      letterSpacing: 2,
    });
    comp.setFrame(13);
    const fading = windows(text);
    expect(fading).toHaveLength(1);
    expect(fading[0]?.opacity).toBeCloseTo(0.5, 5);
    expect(fading[0]?.rects.reduce((sum, r) => sum + r.width, 0)).toBeGreaterThan(80);
  });

  it("follow the easing, and never pass full opacity", () => {
    const opacity = (easing: (t: number) => number) => {
      const fade = { durationInFrames: 10, easing };
      const { comp, text } = mount({ typewriter: { mode: "word", durationInFrames: 1, fade } });
      comp.setFrame(5);
      return windows(text).at(-1)?.opacity;
    };
    expect(opacity((t) => t * 0.5)).toBeLessThan(0.26);
    expect(opacity(() => 1.4)).toBe(1);
    expect(opacity(() => 0)).toBeUndefined();
  });

  it("draw what the finished text draws, only fainter", () => {
    for (const lineHeight of [0.6, 1.4]) {
      // Everything appears at once, so half way in, it is all half there.
      const fade = { durationInFrames: 10, easing: () => 0.5 };
      const typewriter = { mode: "word", step: 1000, fade } as const;
      const fading = pixels(mount({ lineHeight, typewriter }), 5);
      const done = pixels(mount({ lineHeight, typewriter }), 50);
      let worst = 0;
      for (let i = 3; i < done.length; i += 4) {
        worst = Math.max(worst, Math.abs((fading[i] ?? 0) - (done[i] ?? 0) / 2));
      }
      // Overlapping ink of tight lines adds up a little differently.
      expect(worst).toBeLessThan(lineHeight < 1 ? 70 : 3);
    }
  });
});

describe("a highlight sweep", () => {
  const sweep = (config: Partial<TextConfig>, hl: Partial<HighlightConfig> = {}) => {
    const h: HighlightConfig = { start: 0, end: 60, background: "#ff0", ...hl };
    const { comp, text } = mount({ ...config, highlights: [h] });
    return (progress: number) => {
      h.progress = progress;
      comp.setFrame(comp.frame.get() === 1 ? 2 : 1);
      return text;
    };
  };

  it.each([
    ["left-to-right", { text: LONG }],
    ["right-to-left", { text: MIXED, width: 300, direction: "rtl" as const }],
  ])("covers the same width every step, across lines: %s", (_, config) => {
    const at = sweep(config, { end: 45, paddingStart: 5, paddingEnd: 7 });
    const total = swept(at(1));
    const lines = new Set(marks(at(1)).map((m) => m.y())).size;
    expect(lines).toBeGreaterThan(1);
    for (let i = 0; i <= 200; i++) expect(swept(at(i / 200))).toBeCloseTo((total * i) / 200, 5);
  });

  it("fills one line before the next", () => {
    const at = sweep({ text: LONG });
    const first = marks(at(1))[0]?.width() ?? 0;
    const half = marks(at(first / swept(at(1)) / 2));
    expect(half).toHaveLength(1);
    expect(half[0]?.x()).toBeCloseTo(0, 5);
    const later = marks(at((first / swept(at(1))) * 1.1));
    expect(later).toHaveLength(2);
    expect(later[0]?.width()).toBeCloseTo(first, 5);
  });

  it("runs from the right in right-to-left text, and in Hebrew inside other text", () => {
    for (const config of [
      { text: MIXED, direction: "rtl" as const, width: 1200 },
      { text: "say שלום עולם", width: 1200 },
    ]) {
      const range = { start: config.text.indexOf("שלום"), end: config.text.indexOf("עולם") + 4 };
      const at = sweep(config, range);
      const edges = (p: number) => {
        const [m] = marks(at(p));
        return [m?.x() ?? 0, (m?.x() ?? 0) + (m?.width() ?? 0)] as const;
      };
      const [left, right] = edges(1);
      const [from, to] = edges(0.25);
      expect(to).toBeCloseTo(right, 5);
      expect(from).toBeCloseTo(right - (right - left) / 4, 5);
    }
  });

  it("recolors exactly the letters it has reached", () => {
    const at = sweep({ text: LONG }, { color: "#f00", end: 10 });
    const [mark] = marks(at(0.37));
    const [window] = windows(at(0.37));
    expect(window?.rects[0]?.width).toBeCloseTo(mark?.width() ?? 0, 5);
    expect(windows(at(0))).toHaveLength(0);
  });

  it("stays inside its range when progress overshoots", () => {
    const at = sweep({ text: LONG });
    const total = swept(at(1));
    expect(swept(at(1.3))).toBeCloseTo(total, 5);
    expect(marks(at(-0.2))).toHaveLength(0);
    expect(marks(at(Number.NaN))).toHaveLength(0);
  });
});
