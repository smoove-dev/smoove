import Konva from "konva";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Composition } from "../engine/composition.js";
import { Sequence } from "../engine/sequence.js";
import { Text } from "../layout/text/text.js";
import { contrastSweep } from "./contrast.js";
import { sweepContext } from "./purity.js";

let n = 0;
function onBackground(bg: string, size = 1080): { comp: Composition; seq: Sequence } {
  n += 1;
  const comp = new Composition({
    id: `contrast-t${n}`,
    fps: 30,
    durationInFrames: 30,
    width: size,
    height: size,
  });
  const seq = new Sequence({ from: 0, durationInFrames: 30 });
  seq.add(new Konva.Rect({ x: 0, y: 0, width: size, height: size, fill: bg }));
  comp.add(seq);
  return { comp, seq };
}

const PALETTE = ["#0c0b16", "#9a95b8", "#ffd23f"];

afterEach(() => {
  vi.restoreAllMocks();
});

/** Make every pixel read throw, as in a browser, on the frames `on` picks. */
function taint(on: (frame: number) => boolean, comp: Composition): void {
  const proto = Object.getPrototypeOf(Konva.Util.createCanvasElement().getContext("2d"));
  const read = proto.getImageData;
  vi.spyOn(proto, "getImageData").mockImplementation(function (this: unknown, ...args) {
    if (!on(comp.frame.get())) return read.apply(this, args);
    const err = new Error("The canvas has been tainted by cross-origin data.");
    err.name = "SecurityError";
    throw err;
  });
}

describe("contrastSweep", () => {
  it("reports the frames it can't read and still checks the rest", async () => {
    const { comp, seq } = onBackground("#ffd23f");
    const text = new Text({ text: "Ships Monday", fontSize: 34, fill: "#9a95b8" });
    seq.add(text);
    const ctx = sweepContext(comp);
    const [tainted] = ctx.contrastSamples;
    expect(ctx.contrastSamples.length).toBeGreaterThan(1);
    taint((frame) => frame === tainted, comp);
    const hits = await contrastSweep(ctx, PALETTE);
    const unchecked = hits.filter((h) => h.code === "layout/contrast-unchecked");
    expect(unchecked.map((h) => [h.node, h.frame])).toEqual([[text, tainted]]);
    const checked = hits.filter((h) => h.code === "layout/contrast");
    expect(checked.length).toBe(ctx.contrastSamples.length - 1);
  });

  it("says nothing about a frame it can't read when no text there needs checking", async () => {
    const { comp, seq } = onBackground("#ffd23f");
    const at = { fontSize: 34, fill: "#9a95b8", x: 100, y: 100 };
    seq.add(new Text({ ...at, text: "Hidden", visible: false }));
    seq.add(new Text({ ...at, text: "Ghost", opacity: 0.2 }));
    seq.add(new Text({ ...at, text: "Clear", fill: "transparent" }));
    seq.add(new Text({ ...at, text: "Outside", x: 5000 }));
    taint(() => true, comp);
    expect(await contrastSweep(sweepContext(comp), PALETTE)).toEqual([]);
  });

  it("flags small muted text on yellow and suggests the palette's dark", async () => {
    const { comp, seq } = onBackground("#ffd23f");
    seq.add(
      new Text({
        name: "caption",
        text: "Ships Monday",
        fontSize: 34,
        fill: "#9a95b8",
        x: 100,
        y: 100,
      }),
    );
    const hits = await contrastSweep(sweepContext(comp), PALETTE);

    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0]?.code).toBe("layout/contrast");
    expect(hits[0]?.details?.ratio).toBeCloseTo(2.0, 1);
    expect(hits[0]?.details).toMatchObject({
      text: "#9a95b8",
      background: "#ffd23f",
      floor: 4.5,
      suggestion: "#0c0b16",
    });
  });

  it("uses the large-text floor from 48 times u", async () => {
    const { comp, seq } = onBackground("#ffd23f");
    seq.add(new Text({ text: "Big", fontSize: 96, fill: "#9a95b8", x: 100, y: 100 }));
    const hits = await contrastSweep(sweepContext(comp), PALETTE);
    expect(hits[0]?.details?.floor).toBe(3);
  });

  it("leaves text mid-fade for the frames where it holds", async () => {
    const faded = (animate: boolean) => {
      const { comp, seq } = onBackground("#0c0b16");
      const text = new Text({ text: "Ships", fontSize: 34, fill: "#f5f2ff", x: 100, y: 100 });
      seq.add(text);
      // Fades in over the whole clip, or holds at the same faint opacity.
      seq.register((f) => text.opacity(animate ? 0.35 + (0.65 * f) / 29 : 0.35));
      return comp;
    };
    const fading = await contrastSweep(sweepContext(faded(true)), PALETTE);
    expect(fading.filter((h) => h.code === "layout/contrast")).toEqual([]);
    const held = await contrastSweep(sweepContext(faded(false)), PALETTE);
    expect(held.length).toBeGreaterThan(0);
  });

  it("passes light text on near-black", async () => {
    const { comp, seq } = onBackground("#0c0b16");
    seq.add(new Text({ text: "Readable", fontSize: 34, fill: "#f5f2ff", x: 100, y: 100 }));
    expect(await contrastSweep(sweepContext(comp), PALETTE)).toEqual([]);
  });

  it("skips faint decoration and text with no fill", async () => {
    const { comp, seq } = onBackground("#ffd23f");
    seq.add(
      new Text({ text: "Ghost", fontSize: 200, fill: "#fff3c0", opacity: 0.2, x: 0, y: 300 }),
    );
    seq.add(new Text({ text: "Outline", fontSize: 60, fill: "", x: 100, y: 700 }));
    expect(await contrastSweep(sweepContext(comp), PALETTE)).toEqual([]);
  });

  it("judges by the worst tenth of the background, not its average", async () => {
    const { comp, seq } = onBackground("#f0f0f0");
    seq.add(new Konva.Rect({ x: 0, y: 0, width: 700, height: 1080, fill: "#111111" }));
    seq.add(
      new Text({ text: "Contrast across the split", fontSize: 60, fill: "#333333", x: 40, y: 500 }),
    );
    const hits = await contrastSweep(sweepContext(comp), null);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0]?.details?.background).toBe("#111111");
  });

  it("skips text a closed clip window hides", async () => {
    const { comp, seq } = onBackground("#ffd23f");
    const window = new Konva.Group({ clip: { x: 0, y: 0, width: 0, height: 200 } });
    window.add(new Text({ text: "Hidden", fontSize: 34, fill: "#9a95b8", x: 100, y: 100 }));
    seq.add(window);
    expect(await contrastSweep(sweepContext(comp), PALETTE)).toEqual([]);
  });

  it("skips typewriter text that hasn't been typed yet", async () => {
    const { comp, seq } = onBackground("#ffd23f");
    seq.add(
      new Text({
        text: "Not yet",
        fontSize: 34,
        fill: "#9a95b8",
        x: 100,
        y: 100,
        typewriter: { startFrame: 100, durationInFrames: 10 },
      }),
    );
    expect(await contrastSweep(sweepContext(comp), PALETTE)).toEqual([]);
  });
});
