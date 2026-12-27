import { FontLibrary } from "skia-canvas";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Font } from "./font.js";
import { Text } from "./text.js";

const LORA = new URL("../../test/fixtures/lora-400-normal.woff2", import.meta.url).pathname;

/**
 * Stands in for a page whose `@font-face` rules split a family by
 * `unicode-range`: a request loads only the files its text needs, and a request
 * without text means a single space, as in the browser. Requests settle by hand.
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

  check(_font: string, text = " "): boolean {
    return this._files(text).every((f) => this._loaded.has(f));
  }

  load(font: string, text = " "): Promise<unknown[]> {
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
