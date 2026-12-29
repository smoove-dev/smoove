import "./register.js";
import {
  copyFileSync,
  fstatSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Audio, Video } from "@smoove/media";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { mixAudio } from "./audio-mix.js";
import { renderStill } from "./index.js";
import { MediaInput } from "./media-input-source.js";
import { loadServerMedia } from "./media-server.js";
import { makeComp, writeWav } from "./test/media-fixtures.js";

const dir = mkdtempSync(join(tmpdir(), "smoove-open-files-"));
const original = fileURLToPath(
  new URL("../../docs/src/demos/assets/sync-test-1.mp4", import.meta.url),
);
const crash = vi.fn();

beforeAll(async () => {
  // So that the tests stop while the file opens, and not while this loads.
  await loadServerMedia();
  // An aborted load is logged.
  vi.spyOn(console, "error").mockImplementation(() => {});
  process.on("unhandledRejection", crash);
});
afterAll(() => {
  process.off("unhandledRejection", crash);
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
  expect(crash).not.toHaveBeenCalled();
});

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const video = (src: string) => new Video({ src, width: 64, height: 48 });

/** A clip of its own for each test, so a leak in one doesn't show up in the next. */
function newClip(): string {
  const clip = join(mkdtempSync(join(dir, "clip-")), "clip.mp4");
  copyFileSync(original, clip);
  return clip;
}

/** How many handles this process has open on `file`. */
function handles(file: string): number {
  const { dev, ino } = statSync(file);
  return readdirSync("/dev/fd").filter((fd) => {
    try {
      const open = fstatSync(Number(fd));
      return open.dev === dev && open.ino === ino;
    } catch {
      return false; // The one that listed the folder.
    }
  }).length;
}

/** Long enough for a file that still opens to show up, and then for it to close. */
async function expectClosed(file: string): Promise<void> {
  await wait(200);
  await vi.waitFor(() => expect(handles(file)).toBe(0), { timeout: 2000 });
}

// Windows has no /dev/fd.
describe.skipIf(process.platform === "win32")("the file of a local source", () => {
  it("is open while the source is in use, and closes with it", async () => {
    const clip = newClip();
    const media = new MediaInput(clip);
    await media.wait(media.input.getPrimaryVideoTrack());
    expect(handles(clip)).toBe(1);
    media.dispose();
    await expectClosed(clip);
  });

  it("closes for every file of a playlist", async () => {
    const segment = newClip();
    const playlist = join(dir, "list.m3u8");
    const lines = ["#EXTM3U", "#EXT-X-TARGETDURATION:60", "#EXTINF:60,", segment, "#EXT-X-ENDLIST"];
    writeFileSync(playlist, lines.join("\n"));
    for (let i = 0; i < 50; i++) {
      const media = new MediaInput(playlist);
      const width = media.input.getPrimaryVideoTrack().then((track) => track?.getDisplayWidth());
      media.wait(width).catch(() => {});
      for (let turn = 0; turn < i; turn++) await new Promise(setImmediate);
      media.dispose();
    }
    const media = new MediaInput(playlist);
    const track = await media.wait(media.input.getPrimaryVideoTrack());
    expect(await track?.getDisplayWidth()).toBeGreaterThan(0);
    media.dispose();
    await expectClosed(playlist);
    await expectClosed(segment);
  });

  it("closes when the source is disposed while the file opens", async () => {
    const clip = newClip();
    for (let i = 0; i < 100; i++) {
      const media = new MediaInput(clip);
      media.wait(media.input.getPrimaryVideoTrack()).catch(() => {});
      media.dispose();
    }
    await expectClosed(clip);
  });

  it("closes when a video is destroyed while it loads", async () => {
    const clip = newClip();
    // Each one is destroyed a little later than the last, to hit every step of loading.
    for (let i = 0; i < 100; i++) {
      const node = video(clip);
      const frame = makeComp(node).renderFrame(0);
      frame.catch(() => {});
      for (let turn = 0; turn < i % 25; turn++) await new Promise(setImmediate);
      node.destroy();
    }
    await expectClosed(clip);
  });

  it("closes when a sound with introspect is destroyed while the file opens", async () => {
    const wav = join(dir, "introspect.wav");
    writeWav(wav, 60);
    for (let i = 0; i < 50; i++) new Audio({ src: wav, introspect: true }).destroy();
    await expectClosed(wav);
  });

  it("closes when a mix is aborted while the file opens", async () => {
    const wav = join(dir, "tone.wav");
    writeWav(wav, 60);
    const sound = {
      id: "a",
      src: wav,
      startFrame: 0,
      endFrame: 1799,
      mediaInSeconds: 0,
      playbackRate: 1,
      volume: 1,
    };
    for (let i = 0; i < 50; i++) {
      const abort = new AbortController();
      const mixed = mixAudio([sound], 30, 60, 0, abort.signal);
      for (let turn = 0; turn < i % 10; turn++) await Promise.resolve();
      abort.abort();
      await expect(mixed).rejects.toThrow();
    }
    await expectClosed(wav);
  });

  it("closes when a render is aborted, once the video is destroyed", async () => {
    const clip = newClip();
    for (let i = 0; i < 50; i++) {
      const comp = makeComp(video(clip));
      const abort = new AbortController();
      const frame = renderStill(comp, { frame: 0, signal: abort.signal });
      for (let turn = 0; turn < i % 25; turn++) await new Promise(setImmediate);
      abort.abort();
      await frame.catch(() => {});
      comp.destroy();
    }
    await expectClosed(clip);
  });
});
