import { describe, expect, it, vi } from "vitest";
import { Composition, type CompositionOptions } from "../engine/composition.js";
import { Sequence } from "../engine/sequence.js";
import { Rect } from "../layout/shapes.js";
import { Text } from "../layout/text/text.js";
import { runChecks } from "./checks.js";

const LONG =
  "This sentence is longer than the eighty characters that a finding shows of a single node.";

/** One scene of 30 frames per text, one after the other. */
function build(texts: string[], options: Partial<CompositionOptions> = {}) {
  const comp = new Composition({
    id: "words",
    fps: 30,
    width: 640,
    height: 360,
    durationInFrames: 30 * Math.max(1, texts.length),
    ...options,
  });
  texts.forEach((text, i) => {
    const seq = new Sequence({ from: i * 30, durationInFrames: 30 });
    seq.add(new Text({ text, fontSize: 24, fill: "#fff" }));
    comp.add(seq);
  });
  return comp;
}
const check = async (comp: Composition) =>
  (await runChecks(comp, null, { groups: ["a11y"] })).findings;

describe("a11y/no-transcript", () => {
  it("lists the text a video shows, once each", async () => {
    const found = await check(build(["Meet smoove", "Install it", "Meet smoove"]));
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({
      code: "a11y/no-transcript",
      severity: "warning",
      held: false,
      composition: "words",
      node: null,
      frames: [],
      details: { text: ["Meet smoove", "Install it"] },
    });
    expect(found[0]?.message).toContain('Text it shows: "Meet smoove", "Install it".');
    expect(found[0]?.message).toContain('set transcript: ""');
  });

  it("leaves out text that never shows, and keeps long text whole", async () => {
    const comp = build([LONG]);
    const seq = new Sequence({ from: 0, durationInFrames: 30 });
    seq.add(new Text({ text: "ghost", opacity: 0 }), new Text({ text: "gone", visible: false }));
    comp.add(seq);
    expect((await check(comp))[0]?.details).toEqual({ text: [LONG] });
  });

  it("lists text that types itself out once, in full", async () => {
    const comp = build([]);
    const seq = new Sequence({ from: 0, durationInFrames: 30 });
    const text = new Text({ text: "" });
    seq.add(text);
    seq.register((frame) => void text.setText("npm install".slice(0, frame)));
    comp.add(seq);
    expect((await check(comp))[0]?.details).toEqual({ text: ["npm install"] });
  });

  it("names at most 30 texts in the message", async () => {
    const texts = Array.from({ length: 32 }, (_, i) => `line ${i}.`);
    const [found] = await check(build(texts));
    expect(found?.details).toEqual({ text: texts });
    expect(found?.message).toContain('"line 29.", and 2 more.');
    expect(found?.message).not.toContain("line 30.");
  });

  it("is quiet when the author wrote words, and never runs a function", async () => {
    const words = vi.fn(() => "a");
    const written: Partial<CompositionOptions>[] = [
      { transcript: "Meet smoove." },
      { transcript: "" },
      { captions: { 0: "Meet smoove" } },
      { transcript: words },
    ];
    for (const options of written) expect(await check(build(["Hi"], options))).toEqual([]);
    expect(words).not.toHaveBeenCalled();
  });

  it("is quiet for a video without text", async () => {
    const comp = build([]);
    const seq = new Sequence();
    seq.add(new Rect({ width: 10, height: 10, fill: "red" }));
    comp.add(seq);
    expect(await check(comp)).toEqual([]);
  });

  it("belongs to the a11y group, which runs by default", async () => {
    const codes = async (groups?: ["layout"]) =>
      (await runChecks(build(["Hi"]), null, { groups })).findings.map((f) => f.code);
    expect(await codes(["layout"])).not.toContain("a11y/no-transcript");
    expect(await codes()).toContain("a11y/no-transcript");
  });
});
