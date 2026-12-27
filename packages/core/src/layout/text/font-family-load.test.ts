import Konva from "konva";
import { FontLibrary } from "skia-canvas";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TextPath } from "../shapes.js";
import { Font } from "./font.js";
import { Text } from "./text.js";

const LORA = new URL("../../test/fixtures/lora-400-normal.woff2", import.meta.url).pathname;

/**
 * Stands in for a page whose `@font-face` rules split a family by
 * `unicode-range`: a request loads only the files its text needs, and a request
 * without text means a single space, as in the browser. Requests settle by hand.
 * An unquoted family word that starts with a digit is a syntax error, as in CSS.
 */
class SplitFonts {
  readonly requests: { font: string; text: string }[] = [];
  private readonly _loaded = new Set<string>();
  private readonly _pending: ((ok: boolean) => void)[] = [];

  private _files(text: string): string[] {
    return [
      ...new Set([...text].map((c) => (c >= "\u0590" && c <= "\u05ff" ? "hebrew" : "latin"))),
    ];
  }

  private _parse(font: string): void {
    const families = font.slice(font.indexOf("px ") + 3).replace(/"[^"]*"|'[^']*'/g, "quoted");
    if (/(^|[\s,])\d/.test(families)) throw new SyntaxError(`Could not resolve '${font}'`);
  }

  check(font: string, text = " "): boolean {
    this._parse(font);
    return this._files(text).every((f) => this._loaded.has(f));
  }

  load(font: string, text = " "): Promise<unknown[]> {
    this._parse(font);
    this.requests.push({ font, text });
    return new Promise((resolve, reject) => {
      this._pending.push((ok) => {
        if (!ok) return reject(new Error("network"));
        for (const f of this._files(text)) this._loaded.add(f);
        resolve([]);
      });
    });
  }

  /** Settle the oldest unsettled request, then let the Text react. */
  async settle(ok = true): Promise<void> {
    this._pending.shift()?.(ok);
    await new Promise((r) => setTimeout(r, 0));
  }
}

let fonts: SplitFonts;
beforeEach(() => {
  fonts = new SplitFonts();
  vi.stubGlobal("document", { fonts });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const texts = () => fonts.requests.map((r) => r.text);

describe("Text with a bare fontFamily loads the files its text needs", () => {
  it("requests the face for its own text", () => {
    new Text({ text: "שלום", fontFamily: "Split", fontStyle: "bold", fontSize: 40 });
    expect(fonts.requests).toEqual([{ font: "bold 40px Split", text: "שלום" }]);
  });

  it("requests again when setText brings letters from another file", async () => {
    const label = new Text({ text: "Hello", fontFamily: "Split", fontSize: 40 });
    await fonts.settle();
    label.setText("שלום");
    expect(texts()).toEqual(["Hello", "שלום"]);
  });

  it("requests nothing when the new letters are already loaded", async () => {
    const label = new Text({ text: "Hello", fontFamily: "Split", fontSize: 40 });
    await fonts.settle();
    label.setText("World");
    expect(texts()).toEqual(["Hello"]);
  });

  it("doesn't repeat a request for letters already asked for, even if it fails", async () => {
    const label = new Text({ text: "0123456789", fontFamily: "Split", fontSize: 40 });
    for (let i = 0; i < 50; i++) label.setText(String(i));
    await fonts.settle(false);
    for (let i = 0; i < 50; i++) label.setText(String(i));
    expect(texts()).toEqual(["0123456789"]);
  });

  it("requests nothing as a typewriter reveals", () => {
    const typed = new Text({
      text: "שלום",
      fontFamily: "Split",
      fontSize: 40,
      typewriter: { mode: "letter" },
    });
    for (let f = 0; f < 10; f++) typed._kmTick(f);
    expect(texts()).toEqual(["שלום"]);
  });

  it("leaves a declarative font to load itself", () => {
    const font = new Font({ family: "Declared", faces: [{ src: LORA }] });
    vi.spyOn(font, "load").mockResolvedValue();
    const label = new Text({ text: "Hello", font, fontSize: 40 });
    label.setText("שלום");
    expect(texts()).toEqual([]);
  });

  it("hugs the current text when an older request lands late", async () => {
    const label = new Text({ text: "old", fontFamily: "SplitLora", fontSize: 40 });
    label.setText("much newer");
    const before = label.width();

    FontLibrary.use("SplitLora", [LORA]);
    await fonts.settle();

    const reference = new Text({ text: "much newer", fontFamily: "SplitLora", fontSize: 40 });
    expect(label.getText()).toBe("much newer");
    expect(reference.width()).not.toBeCloseTo(before, 0);
    expect(label.width()).toBeCloseTo(reference.width(), 3);
  });

  it("ignores a request that lands after the node is destroyed", async () => {
    const label = new Text({ text: "Hello", fontFamily: "Split", fontSize: 40 });
    const width = label.width();
    label.destroy();
    await fonts.settle();
    expect(label.width()).toBe(width);
  });

  it("reports the face as not loaded while its text's file is missing", async () => {
    const label = new Text({ text: "Hello", fontFamily: "Split", fontSize: 40 });
    await fonts.settle();
    expect(label._kmProbeText().font.loaded).toBe(true);
    label.setText("שלום");
    expect(label._kmProbeText().font.loaded).toBe(false);
  });
});

describe("Text quotes the family names CSS can't read bare", () => {
  it.each([
    ["a word that starts with a digit", "Source Sans 3", '"Source Sans 3"'],
    ["a single word that starts with a digit", "8bit", '"8bit"'],
    ["one such name in a list", "Inter, Source Sans 3, serif", 'Inter, "Source Sans 3", serif'],
    ["spaces around names", "  Source Sans 3 ,serif ", '"Source Sans 3", serif'],
    ["two spaces inside a name", "My  Font", '"My  Font"'],
    ["a line break inside a name", "Source\n  Sans 3", '"Source Sans 3"'],
    ["other characters CSS rejects", "M+ Rounded", '"M+ Rounded"'],
    ["a plain list", "Open Sans, sans-serif", '"Open Sans", sans-serif'],
    ["generic names", "system-ui, -apple-system, serif", "system-ui, -apple-system, serif"],
    ["names outside ASCII", "游ゴシック", "游ゴシック"],
    ["reserved CSS words", "Default, revert-layer, serif", '"Default", "revert-layer", serif'],
    ["apostrophes in names", "Kid's Font, Bob's Font", `"Kid's Font", "Bob's Font"`],
    ["double quotes", '"Source Sans 3", serif', '"Source Sans 3", serif'],
    ["single quotes", "'Source Sans 3', serif", "'Source Sans 3', serif"],
    ["a comma inside quotes", "'Sans, 3', Exo 2", `'Sans, 3', "Exo 2"`],
  ])("%s", (_case, fontFamily, expected) => {
    new Text({ text: "Hello", fontFamily, fontSize: 40 });
    expect(fonts.requests.map((r) => r.font)).toEqual([`normal 40px ${expected}`]);
  });

  it("reports whether such a face is loaded", async () => {
    const label = new Text({ text: "Hello", fontFamily: "Source Sans 3", fontSize: 40 });
    expect(label._kmProbeText().font.loaded).toBe(false);
    await fonts.settle();
    expect(label._kmProbeText().font.loaded).toBe(true);
  });
});

// skia accepts the bare name, so these check the string the canvas gets.
describe("Konva measures and draws with the same quotes", () => {
  const canvasFonts = (label: Text) =>
    label
      .find((n: Konva.Node) => n instanceof Konva.Text)
      .map((n) => (n as Konva.Text)._getContextFont());

  it("for a bare fontFamily", () => {
    const label = new Text({ text: "Hello", fontFamily: "8bit, serif", fontSize: 40 });
    const fonts = canvasFonts(label);
    expect(new Set(fonts)).toEqual(new Set(['normal normal 40px "8bit", serif']));
    expect(label._kmProbeText().font.family).toBe("8bit, serif");
  });

  it("for a declarative font", () => {
    const font = new Font({ family: "8bit", faces: [{ src: LORA, weight: 700 }] });
    vi.spyOn(font, "load").mockResolvedValue();
    const label = new Text({ text: "Hello", font, fontSize: 40 });
    expect(new Set(canvasFonts(label))).toEqual(new Set(['700 normal 40px "8bit"']));
  });

  it("finds a font registered under a name with two spaces", () => {
    FontLibrary.use("Spaced  Lora", [LORA]);
    FontLibrary.use("SpacedReference", [LORA]);
    const width = (fontFamily: string) =>
      new Text({ text: "Hello wide World", fontFamily, fontSize: 40 }).width();
    expect(width("SpacedReference")).not.toBeCloseTo(width("Not Registered"), 0);
    expect(width("Spaced  Lora")).toBeCloseTo(width("SpacedReference"), 3);
  });

  it("for a TextPath", () => {
    const path = new TextPath({ data: "M0 0 L200 0", text: "Hello", fontFamily: "8bit" });
    expect(path._getContextFont()).toBe('normal normal 12px "8bit"');
  });
});
