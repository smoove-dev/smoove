import "./register.js";
import { fileURLToPath } from "node:url";
import { Audio, Video } from "@smoove/media";
import Konva from "konva";
import { expect, it, vi } from "vitest";
import { renderFrames, renderStill } from "./index.js";
import { makeComp } from "./test/media-fixtures.js";

const asset = (name: string) =>
  fileURLToPath(new URL(`../../docs/src/demos/assets/${name}`, import.meta.url));

// Nothing here encodes, so the decoder has to load on its own.
it("analyzes compressed audio", async () => {
  const audio = new Audio({ src: asset("music-a.mp3"), introspect: true });
  await renderStill(makeComp(audio), { frame: 0 });
  expect(audio.envelope.get()?.maxRms).toBeGreaterThan(0);
});

it("draws video frames", async () => {
  const video = new Video({ src: asset("sync-test-1.mp4"), width: 64, height: 48 });
  const withVideo = await renderStill(makeComp(video), { frame: 5 });
  expect(withVideo.equals(await renderStill(makeComp(), { frame: 5 }))).toBe(false);
});

it("names a file it can't read, and still renders the frames without it", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const src = fileURLToPath(import.meta.url); // text, not a video
  const comp = makeComp(new Video({ src, width: 64, height: 48 }), 10);
  await expect(renderStill(comp, { frame: 10 })).rejects.toThrow(src);
  let frames = 0;
  for await (const _ of renderFrames(comp, { range: { from: 0, to: 9 } })) frames++;
  expect(frames).toBe(10);
});

it("leaves a broken video that no sequence runs blank", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const comp = makeComp();
  const layer = new Konva.Layer();
  layer.add(new Video({ src: "gone.mp4", width: 64, height: 48 }));
  comp.add(layer);
  await expect(renderStill(comp, { frame: 0 })).resolves.toBeInstanceOf(Buffer);
});
