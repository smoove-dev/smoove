import "./register.js";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { finished } from "node:stream/promises";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { type FrameRange, renderComposition, renderFrames, renderToStream } from "./index.js";
import { makeComp } from "./test/media-fixtures.js";

let dir: string;
let output: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "smoove-range-"));
  output = join(dir, "out.mp4");
  writeFileSync(output, "the old export");
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** Ranges that can't be rendered from the 15 frames of `makeComp()`. */
const bad: [string, FrameRange, RegExp][] = [
  ["reversed", { from: 10, to: 5 }, /starts at frame 10 and ends at frame 5/],
  ["negative", { from: -3, to: 2 }, /`range\.from` is -3.*0 to 14/],
  ["one past the end", { from: 0, to: 15 }, /`range\.to` is 15.*0 to 14/],
  ["all past the end", { from: 20, to: 25 }, /`range\.from` is 20.*0 to 14/],
  ["fractional from", { from: 0.5, to: 3 }, /`range\.from` is 0\.5/],
  ["fractional to", { from: 0, to: 2.5 }, /`range\.to` is 2\.5/],
  ["NaN from", { from: Number.NaN, to: 5 }, /`range\.from` is NaN/],
  ["NaN to", { from: 0, to: Number.NaN }, /`range\.to` is NaN/],
  ["endless from", { from: Number.NEGATIVE_INFINITY, to: 5 }, /`range\.from` is -Infinity/],
  ["endless to", { from: 0, to: Number.POSITIVE_INFINITY }, /`range\.to` is Infinity/],
];

/** A composition, and a spy that sees each frame drawn. */
function watched() {
  const comp = makeComp();
  // Ends a render that wrongly starts, also an endless one.
  const drawn = vi.spyOn(comp, "renderFrame").mockRejectedValue(new Error("a frame was drawn"));
  return { comp, drawn };
}

async function framesOf(range?: FrameRange): Promise<number[]> {
  const frames: number[] = [];
  for await (const { frame } of renderFrames(makeComp(), { range })) frames.push(frame);
  return frames;
}

it.each(bad)("renderComposition rejects a range: %s", async (_name, range, message) => {
  const { comp, drawn } = watched();
  await expect(renderComposition(comp, { output, range })).rejects.toThrow(message);
  expect(drawn).not.toHaveBeenCalled();
  expect(readFileSync(output, "utf8")).toBe("the old export");
  expect(readdirSync(dir)).toEqual(["out.mp4"]);
});

it.each(bad)("renderFrames rejects a range: %s", async (_name, range, message) => {
  const { comp, drawn } = watched();
  await expect(renderFrames(comp, { range }).next()).rejects.toThrow(message);
  expect(drawn).not.toHaveBeenCalled();
});

it.each(bad)("renderToStream rejects a range: %s", async (_name, range, message) => {
  const { comp, drawn } = watched();
  const { stream, done } = renderToStream(comp, { range });
  const read = expect(finished(stream)).rejects.toThrow(message);
  await expect(done).rejects.toThrow(message);
  await read;
  expect(drawn).not.toHaveBeenCalled();
});

it("renders a single frame, also the first and the last", async () => {
  for (const frame of [0, 5, 14]) {
    const range = { from: frame, to: frame };
    expect(await framesOf(range)).toEqual([frame]);
    expect(await renderComposition(makeComp(), { output, range })).toMatchObject({ frames: 1 });
    const { stream, done } = renderToStream(makeComp(), { range });
    stream.resume();
    expect(await done).toMatchObject({ frames: 1 });
  }
  expect(readFileSync(output).byteLength).toBeGreaterThan(1000);
});

it("renders the whole composition, given in full or left out", async () => {
  const all = Array.from({ length: 15 }, (_, i) => i);
  expect(await framesOf()).toEqual(all);
  expect(await framesOf({ from: 0, to: 14 })).toEqual(all);
});

it("fills in an end that plain JavaScript leaves out", async () => {
  expect(await framesOf({ from: 12 } as FrameRange)).toEqual([12, 13, 14]);
  expect(await framesOf({ to: 2 } as FrameRange)).toEqual([0, 1, 2]);
});
