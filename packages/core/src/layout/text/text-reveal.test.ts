import Konva from "konva";
import { afterEach, describe, expect, it, vi } from "vitest";
import { contentVersion } from "../../effects/dirty.js";
import {
  Clip,
  Composition,
  Flex,
  type FlexConfig,
  type FontFaceRef,
  type HighlightConfig,
  Rect,
  Sequence,
  Text,
  type TextConfig,
} from "../../index.js";
import { dump } from "../../test/random-scene.js";
import type { BidiLine } from "./bidi.js";
import type { Geometry } from "./geometry.js";
import type { GlyphWindow } from "./glyph-windows.js";
import type { LineInk } from "./ink.js";
import * as inkModule from "./ink.js";
import { LineText } from "./line-text.js";

const LONG =
  "I have used it every day for three months and it still looks new. The fabric is soft, the stitching is solid, and it washes well.";
const MIXED = "שלום עולם, this is English בתוך משפט אחד ארוך 123 ועוד";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

let n = 0;
function mount(config: Partial<TextConfig>, inFlex?: FlexConfig) {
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
    const flex = new Flex({ width: 600, flexDirection: "column", ...inFlex });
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
  const cases: Record<string, [Partial<TextConfig>, FlexConfig?]> = {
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
      {},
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

  it("doesn't wrap again in a column with no width that something else grows", () => {
    const { comp, text } = mount(
      { width: undefined, typewriter: { durationInFrames: 60 } },
      { width: undefined },
    );
    const bar = new Rect({ width: 10, height: 10 });
    (text.getParent() as Flex).add(bar);
    comp.setFrame(1);
    const { x, width } = text.attrs;
    const wraps = vi.spyOn(LineText.prototype, "_setTextData");
    for (let f = 2; f < 50; f++) {
      bar.height(f + 10);
      comp.setFrame(f);
    }
    expect(wraps).not.toHaveBeenCalled();
    expect(text.attrs.width).toBe(width);
    expect(text.x()).toBe(x);
  });

  it("measures and changes nothing once it has finished", () => {
    for (const flex of [undefined, {}]) {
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

  it("when a face that loads says so, though nothing we compare changed", async () => {
    let land = (): void => {};
    const loading = new Promise<void>((resolve) => {
      land = resolve;
    });
    const font = {
      family: "Late",
      weight: "400",
      style: "normal",
      isLoaded: false,
      whenReady: () => loading,
    } as unknown as FontFaceRef;
    const { text } = mount({ font });
    const hugging = mount({ font, text: "short", width: undefined }).text;
    const hugged = hugging.width();
    const lines = text.measure().lines?.length ?? 0;
    const { height } = text._measureForFlex(500);

    type Inner = { _getTextWidth(s: string): number };
    const inner = LineText.prototype as unknown as Inner;
    const narrow = inner._getTextWidth;
    vi.spyOn(inner, "_getTextWidth").mockImplementation(function (this: Inner, s) {
      return narrow.call(this, s) * 2;
    });
    land();
    await loading;
    await Promise.resolve();
    expect(text.measure().lines?.length).toBeGreaterThan(lines);
    expect(text._measureForFlex(500).height).toBeGreaterThan(height);
    expect(hugging.width()).toBeCloseTo(hugged * 2, 5);
  });

  it("looks through the page's fonts once for all the texts of a sequence", () => {
    const faces = new Set([{ status: "loaded" }]);
    const { comp, seq } = mount({ typewriter });
    for (let i = 0; i < 9; i++) seq.add(new Text({ text: LONG, width: 300, typewriter }));
    vi.stubGlobal("document", { fonts: faces });
    comp.setFrame(3);
    const walk = vi.spyOn(faces, "forEach");
    comp.setFrame(4);
    expect(walk).toHaveBeenCalledTimes(1);
  });

  it("on the frame a clip between two texts adds a face", () => {
    const faces = new Set([{ status: "loaded" }]);
    const { comp, seq } = mount({ typewriter });
    const clip = new Clip({ durationInFrames: 200 });
    clip.register((frame) => {
      if (frame === 5) faces.add({ status: "loaded" });
    });
    seq.add(clip);
    const after = new Text({ text: LONG, width: 300, typewriter });
    seq.add(after);
    vi.stubGlobal("document", { fonts: faces });
    comp.setFrame(4);
    const wraps = vi.spyOn(after.findOne("Text") as LineText, "_setTextData");
    comp.setFrame(5);
    expect(wraps).toHaveBeenCalled();
  });

  it("moves a standing caret along with the letters", () => {
    const config = { text: "short", typewriter: { step: 100, cursor: { blink: false } } };
    const { comp, text } = mount(config);
    const caret = () => text.findOne<Konva.Rect>("Rect")?.x() ?? 0;
    comp.setFrame(10);
    const left = caret();
    text.setAttr("align", "right");
    comp.setFrame(11);
    expect(caret()).toBeCloseTo(500, 0);
    expect(left).toBeLessThan(200);
  });

  it("puts back a size that was set and taken away again", () => {
    const { comp, seq, text } = mount(
      { text: "short", width: undefined, maxWidth: 200 },
      { alignItems: "flex-start" },
    );
    const placed = text.width();
    expect(placed).not.toBe(200);
    seq.register((frame) => {
      if (frame === 5) text.width(200).width("auto");
    });
    comp.setFrame(5);
    expect(text.width()).toBe(placed);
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

describe("typed letters are drawn whole", () => {
  const TAILS = "gjpqy (jolly) gypsy,\nHÅÉ quay jpg";
  const cases: Record<string, Partial<TextConfig>> = {
    "one line": { text: "typing gjpqy", width: 600 },
    "several lines": { text: TAILS },
    "tight lines": { text: TAILS, lineHeight: 0.6 },
    "loose lines": { text: TAILS, lineHeight: 1.6 },
    "right-to-left": { text: "קוץ ףךן שלום\nלך עץ gjpqy", direction: "rtl" },
    "letter spacing": { text: TAILS, letterSpacing: 5 },
    italic: { text: "jiffy off\nfluff", fontStyle: "italic" },
    justified: { text: LONG, align: "justify", fontSize: 40 },
  };
  const base = { fontFamily: "Arial", fontSize: 60, lineHeight: 1, y: 60 };
  const timings: Record<string, TextConfig["typewriter"]> = {
    words: { mode: "word", durationInFrames: 20 },
    letters: { durationInFrames: 20 },
    "stepped words": { mode: "word", step: 1 },
    "fading words": { mode: "word", durationInFrames: 20, fade: true },
    "fading letters": { step: 5, fade: { durationInFrames: 6 } },
  };

  for (const [name, config] of Object.entries(cases)) {
    it.each(
      Object.entries(timings),
    )(`once typing ends, like text that never typed: ${name}, %s`, (_, typewriter) => {
      const plain = pixels(mount({ ...base, ...config }), 150);
      expect(pixels(mount({ ...base, ...config, typewriter }), 150).equals(plain)).toBe(true);
    });
  }

  it.each([0.6, 1])("while the line below is still hidden, at line height %s", (lineHeight) => {
    const typewriter = { mode: "word", step: 1 } as const;
    // The first frame has typed one word, which is all of the first line.
    const typing = mount({ ...base, lineHeight, text: "gjpqy\nHÅÉ gjpqy", typewriter });
    const alone = mount({ ...base, lineHeight, text: "gjpqy" });
    expect(pixels(typing, 0).equals(pixels(alone, 0))).toBe(true);
  });

  it.each([
    ["left-to-right", { text: "gjpqy HHHH" }],
    ["right-to-left", { text: "ץךףקן שששש", direction: "rtl" as const }],
  ])("in the middle of a line: %s", (_, config) => {
    // Both words are as wide as they were, so the first one stands where it will stay.
    const first = config.text.split(" ")[0] as string;
    for (const fade of [undefined, { durationInFrames: 10, easing: () => 1 }]) {
      const typewriter = { mode: "word", step: 0.1, fade } as const;
      const typing = mount({ ...base, ...config, typewriter });
      const alone = mount({ ...base, ...config, text: first });
      // Typed at frame 9, and still fading at 12, though already at full opacity.
      expect(pixels(typing, 12).equals(pixels(alone, 12))).toBe(true);
    }
  });

  it.each([
    ["left-to-right", "HHH", { text: "HHH jjj" }],
    ["in other text", "HHH", { text: "HHH jjj שלום" }],
  ])("without the tail of a letter still to come: %s", (_, first, config) => {
    // A "j" reaches back into the space before it.
    for (const fade of [undefined, { durationInFrames: 10, easing: () => 1 }]) {
      const typewriter = { mode: "word", step: 0.1, fade } as const;
      const style = { ...base, fontSize: 120, fontStyle: "italic" };
      const typing = mount({ ...style, ...config, typewriter });
      const alone = mount({ ...style, text: first });
      expect(pixels(typing, 12).equals(pixels(alone, 12))).toBe(true);
      // And once the "j" comes, all of it does, also while it fades.
      const both = mount({ ...style, text: "HHH jjj" });
      expect(pixels(typing, 22).equals(pixels(both, 22))).toBe(true);
    }
  });
});

describe("fading words", () => {
  const opacities = (typewriter: TextConfig["typewriter"], frames: number[]) => {
    const { comp, seq, text } = mount({ text: "HHHH IIII", typewriter });
    return frames.map((f) => {
      comp.setFrame(f);
      seq.draw();
      const last = windows(text).at(-1);
      return last && Number(last.opacity.toFixed(4));
    });
  };

  it.each(["word", "letter"] as const)("start from nothing when they appear: %s mode", (mode) => {
    const units = mode === "word" ? 2 : 9;
    const durationInFrames = units * 20;
    const at = (units - 1) * 20 + 10;
    const typewriter = { mode, durationInFrames, fade: { durationInFrames: 10 } } as const;
    const got = opacities(typewriter, [at - 1, at, at + 1, at + 5, at + 9, at + 10]);
    expect(got).toEqual([undefined, undefined, 0.1, 0.5, 0.9, undefined]);
    // The same with a late start.
    const late = opacities({ ...typewriter, startFrame: 7 }, [at + 7, at + 8, at + 12]);
    expect(late).toEqual([undefined, 0.1, 0.5]);
  });

  it("fade the same with a step", () => {
    const typewriter = { mode: "word", step: 0.05, fade: { durationInFrames: 10 } } as const;
    expect(opacities(typewriter, [38, 39, 40, 44, 48, 49])).toEqual([
      undefined,
      undefined,
      0.1,
      0.5,
      0.9,
      undefined,
    ]);
  });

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

  it("end before the next word starts, also when the letters are kerned", () => {
    // Stands in for a kerned font: a pair of a space and a capital sits closer.
    const measure = Konva.Text.prototype.measureSize;
    vi.spyOn(Konva.Text.prototype, "measureSize").mockImplementation(function (
      this: Konva.Text,
      s: string,
    ) {
      const m = measure.call(this, s);
      return { ...m, width: m.width - 7 * (s.match(/ [A-Z]/g)?.length ?? 0) };
    });
    const words = "Meet Anna Today and Anna Again";
    for (const boxW of [900, 230]) {
      const { comp, text } = mount({
        text: words,
        width: boxW,
        typewriter: { mode: "word", step: 0.1, fade: { durationInFrames: 9 } },
        highlights: [{ start: 5, end: 10, background: "#ff0" }],
      });
      comp.setFrame(23);
      const line = (text.measure().lines ?? []).find((l) => l.range.start <= 5 && l.range.end > 5);
      const from = line?.range.start ?? 0;
      const inner = text.findOne("Text") as Konva.Text;
      const width = (end: number) => inner.measureSize(words.slice(from, end)).width;
      const to = width(Math.min(10, line?.range.end ?? 0));
      const [rect] = windows(text)[0]?.rects ?? [];
      // In the middle of the space between the words.
      expect((rect?.x ?? 0) + (rect?.width ?? 0)).toBeCloseTo((width(9) + to) / 2, 5);
      const [mark] = marks(text);
      expect((mark?.x() ?? 0) + (mark?.width() ?? 0)).toBeCloseTo(to, 5);
    }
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

  it("recolors none of the padding before the first letter", () => {
    const hl = { color: "#f00", end: 4, paddingStart: 8, paddingEnd: 5 };
    const ltr = sweep({ text: LONG }, hl)(1);
    const rtl = sweep({ text: MIXED, direction: "rtl" }, hl)(1);
    const edges = (text: Text) => {
      const mark = marks(text)[0] as Konva.Rect;
      const rect = windows(text)[0]?.rects[0] ?? { x: 0, width: 0 };
      const before = rect.x - mark.x();
      return [before, mark.width() - rect.width - before];
    };
    expect(edges(ltr)[0]).toBeCloseTo(8, 5);
    expect(edges(ltr)[1]).toBeCloseTo(0, 5);
    expect(edges(rtl)[0]).toBeCloseTo(0, 5);
    expect(edges(rtl)[1]).toBeCloseTo(8, 5);
  });

  it("draws a line in more pieces than a call takes arguments", () => {
    const line = {
      pieces: Array.from({ length: 200_000 }, () => ({ text: "א", rtl: true, textX: 0 })),
    } as unknown as BidiLine;
    const { text } = mount({ text: MIXED, width: 1200, direction: "rtl" });
    const inner = text as unknown as { _geo: Geometry; _lineInk(g: Geometry, li: number): LineInk };
    const geo = { ...inner._geo, bidi: { ...inner._geo.bidi, lines: [line] } } as Geometry;
    // Measuring is the slow part, and not what this is about.
    const ink = { left: 1, right: 2, ascent: 3, descent: 4 };
    vi.spyOn(inkModule, "measureLineInk").mockReturnValue(ink);
    expect(inner._lineInk(geo, 0)).toEqual(ink);
  });

  it("stays inside its range when progress overshoots", () => {
    const at = sweep({ text: LONG });
    const total = swept(at(1));
    expect(swept(at(1.3))).toBeCloseTo(total, 5);
    expect(marks(at(-0.2))).toHaveLength(0);
    expect(marks(at(Number.NaN))).toHaveLength(0);
  });
});

describe("a cloned Text", () => {
  it("keeps its own letters when the original changes", () => {
    const h: HighlightConfig = { start: 0, end: 12, background: "#ff0", color: "#f00" };
    const { comp, seq, text } = mount({
      highlights: [h],
      typewriter: { mode: "word", durationInFrames: 60, fade: true, cursor: true },
    });
    comp.setFrame(20);
    const picture = (node: Konva.Node) => {
      const canvas = node.toCanvas({ x: 0, y: 0, width: 640, height: 200, pixelRatio: 1 });
      const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
      return Buffer.from(ctx.getImageData(0, 0, 640, 200).data);
    };
    const before = picture(text);
    const copy = text.clone();
    const second = copy.clone();
    seq.add(copy, second);
    text.setText("Hi");
    expect(picture(text).equals(before)).toBe(false);
    expect(picture(copy).equals(before)).toBe(true);
    expect(picture(second).equals(before)).toBe(true);
  });
});
