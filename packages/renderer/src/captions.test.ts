// Words are for a player. An export must not run their functions, which may
// fetch something or cost money.
import "./register.js";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Composition, Rect, Sequence } from "@smoove/core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { renderComposition, renderFrames } from "./index.js";
import { FPS } from "./test/media-fixtures.js";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "smoove-captions-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function setup() {
  const captions = vi.fn(() => ({ 0: "a" }));
  const transcript = vi.fn(async () => "a");
  const comp = new Composition<Record<string, unknown>>({
    id: "words",
    width: 64,
    height: 48,
    fps: FPS,
    durationInFrames: 3,
    captions,
    transcript,
  });
  const seq = new Sequence();
  seq.add(new Rect({ width: 64, height: 48, fill: "#ff0000" }));
  comp.add(seq);
  return { comp, captions, transcript };
}

it("renderComposition doesn't run the captions and transcript functions", async () => {
  const { comp, captions, transcript } = setup();
  await renderComposition(comp, { output: join(dir, "out.mp4") });
  comp.setProps({ name: "Ada" });
  await renderComposition(comp, { output: join(dir, "again.mp4") });
  expect(captions).not.toHaveBeenCalled();
  expect(transcript).not.toHaveBeenCalled();
});

it("renderFrames doesn't run them either", async () => {
  const { comp, captions, transcript } = setup();
  let frames = 0;
  for await (const _ of renderFrames(comp)) frames++;
  comp.setProps({ name: "Ada" });
  for await (const _ of renderFrames(comp)) frames++;
  expect(frames).toBe(6);
  expect(captions).not.toHaveBeenCalled();
  expect(transcript).not.toHaveBeenCalled();
});
