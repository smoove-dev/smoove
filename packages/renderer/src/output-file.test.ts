import "./register.js";
import {
  chmodSync,
  lstatSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Audio, Video } from "@smoove/media";
import { ALL_FORMATS, FilePathSource, Input } from "mediabunny";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { renderComposition } from "./index.js";
import { makeComp, writeWav } from "./test/media-fixtures.js";

let dir: string;
let output: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "smoove-output-"));
  output = join(dir, "out.mp4");
  writeFileSync(output, "the old export");
});
afterEach(() => {
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});

function expectUntouched(): void {
  expect(readFileSync(output, "utf8")).toBe("the old export");
  expect(readdirSync(dir)).toEqual(["out.mp4"]);
}

async function expectVideo(path: string): Promise<void> {
  const input = new Input({ formats: ALL_FORMATS, source: new FilePathSource(path) });
  expect((await input.getPrimaryVideoTrack())?.codec).toBe("avc");
  input.dispose();
}

it("keeps the old file when a video is missing", async () => {
  // @smoove/media logs the failure too.
  vi.spyOn(console, "error").mockImplementation(() => {});
  const video = new Video({ src: join(dir, "missing.mp4"), width: 64, height: 48 });
  await expect(renderComposition(makeComp(video, 5), { output })).rejects.toThrow(/missing\.mp4/);
  expectUntouched();
});

it("keeps the old file when the render is aborted partway", async () => {
  const ac = new AbortController();
  const render = renderComposition(makeComp(), {
    output,
    signal: ac.signal,
    onProgress: ({ frame }) => frame === 5 && ac.abort(),
  });
  await expect(render).rejects.toThrow(/render aborted/);
  expectUntouched();
});

it("keeps the old file when the render is aborted after the last frame", async () => {
  const ac = new AbortController();
  const render = renderComposition(makeComp(), {
    output,
    signal: ac.signal,
    onProgress: ({ frame, total }) => frame === total && ac.abort(),
  });
  await expect(render).rejects.toThrow(/render aborted/);
  expectUntouched();
});

it("keeps the old file when the encoder rejects its options", async () => {
  const quality = { videoBitrate: -1, audioBitrate: 128_000 };
  await expect(renderComposition(makeComp(), { output, quality })).rejects.toThrow();
  // Give a file that is still being opened the time to show up.
  await new Promise((resolve) => setTimeout(resolve, 50));
  expectUntouched();
});

it("replaces the old file when the export succeeds, and keeps its permissions", async () => {
  chmodSync(output, 0o600);
  const wav = join(dir, "tone.wav");
  writeWav(wav, 1);
  const result = await renderComposition(makeComp(new Audio({ src: wav })), { output });
  expect(result.output).toBe(output);
  await expectVideo(output);
  expect(readdirSync(dir).sort()).toEqual(["out.mp4", "tone.wav"]);
  if (process.platform !== "win32") expect(statSync(output).mode & 0o777).toBe(0o600);
});

it("writes a new file", async () => {
  const fresh = join(dir, "new.mp4");
  await renderComposition(makeComp(), { output: fresh });
  await expectVideo(fresh);
  expect(readdirSync(dir).sort()).toEqual(["new.mp4", "out.mp4"]);
});

it.skipIf(process.platform === "win32")("writes through a symbolic link", async () => {
  const link = join(dir, "latest.mp4");
  symlinkSync("out.mp4", link);
  await renderComposition(makeComp(), { output: link });
  expect(lstatSync(link).isSymbolicLink()).toBe(true);
  await expectVideo(output);
  expect(readdirSync(dir).sort()).toEqual(["latest.mp4", "out.mp4"]);
});

it.skipIf(process.platform === "win32")("writes straight to a device", async () => {
  await renderComposition(makeComp(), { output: "/dev/null" });
  expect(statSync("/dev/null").isCharacterDevice()).toBe(true);
});
