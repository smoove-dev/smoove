import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Canvas } from "skia-canvas";
import { afterAll, expect, it, vi } from "vitest";
import { writeWav } from "../test/media-fixtures.js";
import { readAudioMap } from "./audio-map.js";
import { framesAt } from "./frames.js";
import { readInfo } from "./info.js";

// A machine where node-av is missing or has no build.
vi.mock("@mediabunny/server", () => {
  throw new Error("no native binding");
});

const root = mkdtempSync(join(tmpdir(), "smoove-cli-no-av-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

it("still reads images and file info", async () => {
  writeFileSync(join(root, "a.png"), new Canvas(40, 30).toBufferSync("png"));
  writeWav(join(root, "a.wav"), { seconds: 1, loud: [] });
  expect(await readInfo(root, "a.png")).toMatchObject({ kind: "image", width: 40, height: 30 });
  expect(await readInfo(root, "a.wav")).toMatchObject({ kind: "audio", hasAudio: true });
});

it("maps the audio of a WAV, which needs no codec", async () => {
  writeWav(join(root, "b.wav"), { seconds: 2, loud: [{ start: 0, end: 1 }] });
  expect((await readAudioMap(root, "b.wav")).duration).toBeCloseTo(2, 1);
});

it("says what is missing for compressed audio", async () => {
  const mp3 = new URL("../../../docs/src/demos/assets/music-a.mp3", import.meta.url);
  copyFileSync(mp3, join(root, "a.mp3"));
  await expect(readAudioMap(root, "a.mp3")).rejects.toMatchObject({
    code: "media-error",
    message: expect.stringContaining("needs the node-av package"),
  });
});

it("says what is missing when a command has to decode", async () => {
  await expect(framesAt(root, "a.mp4", [0], 40).next()).rejects.toMatchObject({
    code: "media-error",
    message: expect.stringMatching(/needs the node-av package.*Node 22\.18.*glibc/),
  });
});
