import "./register.js";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Audio, Video } from "@smoove/media";
import { afterAll, beforeAll, describe, expect, it, type onTestFinished, vi } from "vitest";
import { mixAudio } from "./audio-mix.js";
import { renderComposition, renderFrames, renderStill } from "./index.js";
import { type FlakyServer, flakyServer } from "./test/flaky-server.js";
import { makeComp, writeWav } from "./test/media-fixtures.js";

const clip = fileURLToPath(new URL("../../docs/src/demos/assets/sync-test-1.mp4", import.meta.url));
/** Enough to load the clip and draw its first frames, but not to read all of it. */
const SOME = 3 * 1024 * 1024;

const dir = mkdtempSync(join(tmpdir(), "smoove-lost-"));
const crash = vi.fn();

// Node exits on an unhandled rejection, so none of these may cause one.
beforeAll(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  process.on("unhandledRejection", crash);
});
afterAll(() => {
  process.off("unhandledRejection", crash);
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
  expect(crash).not.toHaveBeenCalled();
});

async function serve(file: string, finished: typeof onTestFinished): Promise<FlakyServer> {
  const server = await flakyServer(file);
  finished(() => server.close());
  return server;
}

const video = (src: string) => new Video({ src, width: 64, height: 48 });

// Most of the time goes to waiting between tries, so wait for all of them at once.
describe.concurrent("media on a server that is gone", () => {
  it("fails the frame when the server can't be reached", async ({ onTestFinished }) => {
    const server = await serve(clip, onTestFinished);
    server.fail = "drop";
    const comp = makeComp(video(server.url), 5);
    await expect(renderStill(comp, { frame: 5 })).rejects.toThrow(`can't read ${server.url}`);
    expect(server.requests).toBe(4);
    await renderStill(comp, { frame: 0 });
  });

  it("fails at once on a missing file", async ({ onTestFinished }) => {
    const server = await serve(clip, onTestFinished);
    server.fail = 404;
    await expect(renderStill(makeComp(video(server.url)), { frame: 0 })).rejects.toThrow("404");
    expect(server.requests).toBe(1);
  });

  it.for(["drop", 503] as const)("fails a render whose server goes away (%s)", async (how, {
    onTestFinished,
  }) => {
    const server = await serve(clip, onTestFinished);
    server.failAfter(SOME, how);
    const comp = makeComp(video(server.url), 0, 600);
    let frames = 0;
    const render = async () => {
      for await (const _ of renderFrames(comp)) frames++;
    };
    await expect(render()).rejects.toThrow(`can't read ${server.url}`);
    expect(frames).toBeGreaterThan(0);

    // The same frame again must not pass with the picture that was left over.
    await expect(comp.renderFrame(frames)).rejects.toThrow(`can't read ${server.url}`);

    // Once the server is back, so is the frame.
    server.failAfter(Number.POSITIVE_INFINITY, how);
    server.fail = null;
    const recovered = await renderStill(comp, { frame: frames });
    const local = await renderStill(makeComp(video(clip), 0, 600), { frame: frames });
    expect(recovered.equals(local)).toBe(true);
  });

  it("survives a server that is only gone for a moment", async ({ onTestFinished }) => {
    const server = await serve(clip, onTestFinished);
    server.fail = 503;
    setTimeout(() => {
      server.fail = null;
    }, 700);
    await renderStill(makeComp(video(server.url)), { frame: 0 });
  });

  it("stops asking a lost server once nothing waits for it", async ({ onTestFinished }) => {
    const server = await serve(clip, onTestFinished);
    const comp = makeComp(video(server.url), 0, 600);
    await comp.renderFrame(0);
    server.fail = "drop";
    await expect(comp.renderFrame(500)).rejects.toThrow(`can't read ${server.url}`);
    const { requests } = server;
    await new Promise((resolve) => setTimeout(resolve, 3000));
    expect(server.requests).toBe(requests);
  });

  it("fails the export when a sound's server can't be reached", async ({ onTestFinished }) => {
    const wav = join(dir, "tone.wav");
    writeWav(wav, 1);
    const server = await serve(wav, onTestFinished);
    server.fail = "drop";
    const comp = makeComp(new Audio({ src: server.url }));
    await expect(renderComposition(comp, { output: join(dir, "out.mp4") })).rejects.toThrow(
      `can't read ${server.url}`,
    );
  });

  it("fails the mix when a sound's server goes away", async ({ onTestFinished }) => {
    const wav = join(dir, "long.wav");
    writeWav(wav, 120);
    const server = await serve(wav, onTestFinished);
    server.failAfter(SOME, "drop");
    const sound = {
      id: "a",
      src: server.url,
      startFrame: 0,
      endFrame: 3599,
      mediaInSeconds: 0,
      playbackRate: 1,
      volume: 1,
    };
    await expect(mixAudio([sound], 30, 120)).rejects.toThrow(`can't read ${server.url}`);
  });
});
