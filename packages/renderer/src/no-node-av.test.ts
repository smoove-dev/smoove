import "./register.js";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Audio, Video } from "@smoove/media";
import { afterAll, beforeEach, expect, it, vi } from "vitest";
import { renderComposition, renderFrames, renderStill, renderToStream } from "./index.js";
import { makeComp, writeWav } from "./test/media-fixtures.js";

// A machine where node-av is missing or has no build.
vi.mock("@mediabunny/server", () => {
  throw new Error("no native binding");
});

const dir = mkdtempSync(join(tmpdir(), "smoove-no-av-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const wav = join(dir, "tone.wav");
writeWav(wav, 1);
const log = vi.spyOn(console, "error").mockImplementation(() => {});
beforeEach(() => log.mockClear());
const video = () => new Video({ src: join(dir, "clip.mp4"), width: 64, height: 48 });

it("renders frames with sound in the composition", async () => {
  const audio = new Audio({ src: wav, introspect: true });
  let frames = 0;
  for await (const _ of renderFrames(makeComp(audio))) frames++;
  expect(frames).toBe(15);
  expect(audio.rmsAt(5)).toBeGreaterThan(0.2);
  expect(log).not.toHaveBeenCalled();
});

it("says what is missing when a video is encoded, and leaves no file", async () => {
  const output = join(dir, "out.mp4");
  await expect(renderComposition(makeComp(), { output })).rejects.toThrow(
    /needs the node-av package.*original error: .+/,
  );
  expect(existsSync(output)).toBe(false);
  const { stream, done } = renderToStream(makeComp(), {});
  stream.on("error", () => {});
  await expect(done).rejects.toThrow(/needs the node-av package/);
});

it("says so when a frame shows a video, and renders the frames that don't", async () => {
  const comp = makeComp(video(), 10);
  await expect(renderStill(comp, { frame: 9 })).resolves.toBeInstanceOf(Buffer);
  await expect(renderStill(comp, { frame: 10 })).rejects.toThrow(/needs the node-av package/);
  await expect(renderStill(comp, { frame: 9 })).resolves.toBeInstanceOf(Buffer);
});
