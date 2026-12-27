import "./register.js";
import { fileURLToPath } from "node:url";
import { Audio, Video } from "@smoove/media";
import { expect, it } from "vitest";
import { renderStill } from "./index.js";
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
