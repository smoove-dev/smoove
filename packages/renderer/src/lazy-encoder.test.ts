import "./register.js";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Audio, Video } from "@smoove/media";
import { ALL_FORMATS, AudioSampleSink, FilePathSource, Input } from "mediabunny";
import { afterAll, expect, it, vi } from "vitest";
import { renderComposition, renderFrames, renderStill } from "./index.js";
import { makeComp, writeWav } from "./test/media-fixtures.js";

const dir = mkdtempSync(join(tmpdir(), "smoove-lazy-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const wav = join(dir, "tone.wav");
const mp4 = join(dir, "out.mp4");
writeWav(wav, 1);

/** Is node-av's native binary in this process? Asked of the OS, so no import path is missed. */
function nodeAvLoaded(): boolean {
  const { sharedObjects } = process.report.getReport() as unknown as { sharedObjects: string[] };
  return sharedObjects.some((path) => path.includes("node-av"));
}

// In order: each test builds on what the process has loaded so far.
it("renders frames and stills without loading node-av", async () => {
  expect(nodeAvLoaded()).toBe(false);
  const audio = new Audio({ src: wav, introspect: true });
  const comp = makeComp(audio);
  let frames = 0;
  for await (const { data } of renderFrames(comp)) {
    expect([...data.subarray(0, 4)]).toEqual([255, 0, 0, 255]);
    frames++;
  }
  expect(frames).toBe(15);
  expect((await renderStill(comp, { frame: 0 })).length).toBeGreaterThan(0);
  expect(audio.rmsAt(5)).toBeGreaterThan(0.2);
  expect(nodeAvLoaded()).toBe(false);
});

it("loads it to write an mp4 with sound", async () => {
  const result = await renderComposition(makeComp(new Audio({ src: wav })), { output: mp4 });
  expect(result.hasAudio).toBe(true);
  expect(nodeAvLoaded()).toBe(true);

  const input = new Input({ formats: ALL_FORMATS, source: new FilePathSource(mp4) });
  expect((await input.getPrimaryVideoTrack())?.codec).toBe("avc");
  const track = await input.getPrimaryAudioTrack();
  if (!track) throw new Error("no audio track");
  expect(track.codec).toBe("aac");
  let peak = 0;
  for await (const sample of new AudioSampleSink(track).samples()) {
    const pcm = new Float32Array(sample.allocationSize({ planeIndex: 0, format: "f32" }) / 4);
    sample.copyTo(pcm, { planeIndex: 0, format: "f32" });
    for (const v of pcm) peak = Math.max(peak, Math.abs(v));
    sample.close();
  }
  input.dispose();
  expect(peak).toBeGreaterThan(0.2);
});

it("throws when a video on screen can't load, instead of waiting for it forever", async () => {
  // @smoove/media logs the failure too.
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const comp = makeComp(new Video({ src: join(dir, "missing.mp4"), width: 64, height: 48 }));
  await expect(renderStill(comp, { frame: 0 })).rejects.toThrow(/missing\.mp4/);
  log.mockRestore();
});
