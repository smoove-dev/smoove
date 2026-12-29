import "./register.js";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Audio, Video } from "@smoove/media";
import { afterAll, beforeAll, describe, expect, it, type onTestFinished, vi } from "vitest";
import { renderStill } from "./index.js";
import { flakyServer } from "./test/flaky-server.js";
import { makeComp, writeWav } from "./test/media-fixtures.js";

const clip = fileURLToPath(new URL("../../docs/src/demos/assets/sync-test-1.mp4", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "smoove-destroyed-"));
const wav = join(dir, "tone.wav");
const crash = vi.fn();

// Node exits on an unhandled rejection, so none of these may cause one.
beforeAll(() => {
  writeWav(wav, 1);
  vi.spyOn(console, "error").mockImplementation(() => {});
  process.on("unhandledRejection", crash);
});
afterAll(() => {
  process.off("unhandledRejection", crash);
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
  expect(crash).not.toHaveBeenCalled();
});

/** A server that answers each request after a second. */
async function slowServer(file: string, finished: typeof onTestFinished) {
  const server = await flakyServer(file);
  finished(() => server.close());
  server.delay = 1000;
  return server;
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Fails when `frame` still waits after 5 seconds. */
async function inTime<T>(frame: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("still waiting after 5 seconds")), 5000);
  });
  return Promise.race([frame, late]).finally(() => clearTimeout(timer));
}

describe.concurrent("media destroyed during a server render", () => {
  // Before the first request, while it waits for an answer, and between two answers.
  it.for([0, 300, 1300])("goes on without a video destroyed after %i ms", async (ms, {
    onTestFinished,
  }) => {
    const server = await slowServer(clip, onTestFinished);
    const video = new Video({ src: server.url, width: 64, height: 48 });
    const comp = makeComp(video);
    const frame = comp.renderFrame(0);
    await wait(ms);
    video.destroy();
    await inTime(frame);
    const empty = await renderStill(makeComp(), { frame: 1 });
    expect((await inTime(renderStill(comp, { frame: 1 }))).equals(empty)).toBe(true);
    await wait(1500); // for the answers that were on their way
  });

  it("draws the video that replaces one that still loads", async ({ onTestFinished }) => {
    const server = await slowServer(clip, onTestFinished);
    const old = new Video({ src: server.url, width: 64, height: 48 });
    const comp = makeComp(old);
    const frame = comp.renderFrame(0);
    const parent = old.getParent();
    old.destroy();
    parent?.add(new Video({ src: clip, width: 64, height: 48 }));
    await inTime(frame);
    const local = makeComp(new Video({ src: clip, width: 64, height: 48 }));
    const expected = await renderStill(local, { frame: 3 });
    expect((await inTime(renderStill(comp, { frame: 3 }))).equals(expected)).toBe(true);
  });

  it("goes on when the server of a destroyed video answers 404", async ({ onTestFinished }) => {
    const server = await slowServer(clip, onTestFinished);
    const video = new Video({ src: server.url, width: 64, height: 48 });
    const comp = makeComp(video);
    const frame = comp.renderFrame(0);
    await wait(300);
    server.fail = 404;
    video.destroy();
    await inTime(frame);
    await wait(1500);
    await inTime(comp.renderFrame(1));
  });

  it("goes on without a sound destroyed while its server is gone", async ({ onTestFinished }) => {
    const server = await slowServer(wav, onTestFinished);
    server.fail = "drop";
    const audio = new Audio({ src: server.url, introspect: true });
    const comp = makeComp(audio);
    const frame = comp.renderFrame(0);
    await wait(300);
    audio.destroy();
    await inTime(frame);
    await inTime(comp.renderFrame(1));
    // And nobody asks that server again, or Node could never exit.
    await wait(1500); // for the answer that was on its way
    const { requests } = server;
    await wait(4000);
    expect(server.requests).toBe(requests);
  });
});
