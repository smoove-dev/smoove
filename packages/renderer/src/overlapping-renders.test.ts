import "./register.js";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { Audio, Video } from "@smoove/media";
import { afterAll, beforeAll, describe, expect, it, onTestFinished, vi } from "vitest";
import { renderComposition, renderFrames, renderStill } from "./index.js";
import { MediaInput } from "./media-input-source.js";
import { type FlakyServer, flakyServer } from "./test/flaky-server.js";
import { makeComp, writeWav } from "./test/media-fixtures.js";

const clip = fileURLToPath(new URL("../../docs/src/demos/assets/sync-test-1.mp4", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "smoove-overlap-"));
const wav = join(dir, "tone.wav");
const crash = vi.fn();

// Node exits on an unhandled rejection, so none of these may cause one.
beforeAll(() => {
  writeWav(wav, 5);
  vi.spyOn(console, "error").mockImplementation(() => {});
  process.on("unhandledRejection", crash);
});
afterAll(async () => {
  await wait(50);
  process.off("unhandledRejection", crash);
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
  expect(crash).not.toHaveBeenCalled();
});

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const video = (src: string) => new Video({ src, width: 64, height: 48 });
const local = (frame: number, from = 0) => renderStill(makeComp(video(clip), from), { frame });

async function serve(file: string): Promise<FlakyServer> {
  const server = await flakyServer(file);
  onTestFinished(() => server.close());
  return server;
}

/** Give up on a silent server after `ms`, for one test. */
function idleTimeout(ms: number): void {
  const usual = MediaInput.idleTimeout;
  MediaInput.idleTimeout = ms;
  onTestFinished(() => {
    MediaInput.idleTimeout = usual;
  });
}

describe("overlapping renders of one composition with a video", { timeout: 10_000 }, () => {
  it.each([
    ["first", true],
    ["second", false],
  ])("keeps the video of a still when the %s one is aborted", async (_name, abortFirst) => {
    const server = await serve(clip);
    server.pause = 20;
    const comp = makeComp(video(server.url));
    const ac = new AbortController();
    const aborted = () => renderStill(comp, { frame: 5, signal: ac.signal });
    const other = () => renderStill(comp, { frame: 5 });
    const [a, b] = abortFirst ? [aborted(), other()] : [other(), aborted()];
    const [lost, kept] = abortFirst ? [a, b] : [b, a];
    const done = expect(lost).rejects.toThrow("render aborted");
    await vi.waitFor(() => expect(server.open).toBeGreaterThan(0));
    ac.abort();
    await done;
    expect((await kept).equals(await local(5))).toBe(true);
  });

  it("lets the other still wait for a silent server until it answers", async () => {
    idleTimeout(400);
    const server = await serve(clip);
    server.fail = "silent";
    const comp = makeComp(video(server.url));
    const ac = new AbortController();
    const lost = expect(renderStill(comp, { frame: 5, signal: ac.signal })).rejects.toThrow(
      "render aborted",
    );
    const kept = renderStill(comp, { frame: 5 });
    await vi.waitFor(() => expect(server.open).toBe(1));
    ac.abort();
    await lost;
    expect(server.open).toBe(1);
    server.fail = null;
    expect((await kept).equals(await local(5))).toBe(true);
  });

  it("keeps the video of a still that starts right after the abort", async () => {
    for (const ms of [0, 5, 20, 100]) {
      const server = await serve(clip);
      server.fail = "silent";
      const comp = makeComp(video(server.url));
      const ac = new AbortController();
      const lost = expect(renderStill(comp, { frame: 5, signal: ac.signal })).rejects.toThrow(
        "render aborted",
      );
      await wait(ms);
      server.fail = null;
      ac.abort();
      const kept = renderStill(comp, { frame: 5 });
      await lost;
      expect((await kept).equals(await local(5))).toBe(true);
    }
  });

  it("keeps a local video, while it loads and during a seek", async () => {
    for (const loaded of [false, true]) {
      for (const together of [false, true]) {
        const comp = makeComp(video(clip));
        if (loaded) await renderStill(comp, { frame: 0 });
        const ac = new AbortController();
        const lost = expect(renderStill(comp, { frame: 9, signal: ac.signal })).rejects.toThrow(
          "render aborted",
        );
        const early = together ? renderStill(comp, { frame: 9 }) : null;
        await new Promise((resolve) => setImmediate(resolve));
        ac.abort();
        const kept = early ?? renderStill(comp, { frame: 9 });
        await lost;
        expect((await kept).equals(await local(9))).toBe(true);
      }
    }
  });

  it("keeps the video of a still when old frames that were aborted finish late", async () => {
    const server = await serve(clip);
    server.pause = 20;
    const comp = makeComp(video(server.url), 10);
    const ac = new AbortController();
    const frames = renderFrames(comp, { signal: ac.signal });
    await frames.next();
    ac.abort();
    const still = renderStill(comp, { frame: 12 });
    await expect(frames.next()).rejects.toThrow("render aborted");
    expect((await still).equals(await local(12, 10))).toBe(true);
  });

  it("finishes an export when a still is aborted meanwhile", async () => {
    const server = await serve(clip);
    server.pause = 20;
    const comp = makeComp(video(server.url));
    const output = join(dir, "kept.mp4");
    const kept = renderComposition(comp, { output, mute: true });
    const ac = new AbortController();
    const lost = expect(renderStill(comp, { frame: 5, signal: ac.signal })).rejects.toThrow(
      "render aborted",
    );
    await vi.waitFor(() => expect(server.open).toBeGreaterThan(0));
    ac.abort();
    await lost;
    expect((await kept).frames).toBe(15);
  });

  it("ends the requests once the last render that wants them is over", async () => {
    const server = await serve(clip);
    server.fail = "silent";
    const comp = makeComp(video(server.url), 10);
    const ac = new AbortController();
    const frames = renderFrames(comp, { signal: ac.signal });
    const others = renderFrames(comp);
    await frames.next();
    await others.next();
    await vi.waitFor(() => expect(server.open).toBe(1));
    ac.abort();
    await wait(100);
    expect(server.open).toBe(1);
    await others.return(undefined);
    await vi.waitFor(() => expect(server.open).toBe(0));
    server.fail = null;
    expect((await renderStill(comp, { frame: 12 })).equals(await local(12, 10))).toBe(true);
  });

  it("ends every render that is aborted, and the next one loads the video again", async () => {
    const server = await serve(clip);
    server.fail = "silent";
    const comp = makeComp(video(server.url));
    const first = new AbortController();
    const second = new AbortController();
    const still = (signal: AbortSignal) =>
      expect(renderStill(comp, { frame: 5, signal })).rejects.toThrow("render aborted");
    const one = still(first.signal);
    const two = still(second.signal);
    await vi.waitFor(() => expect(server.open).toBe(1));
    first.abort();
    // Starts while the first is being aborted, and is aborted in its turn.
    const third = new AbortController();
    const three = still(third.signal);
    second.abort();
    third.abort();
    await Promise.all([one, two, three]);
    await vi.waitFor(() => expect(server.open).toBe(0));
    server.fail = null;
    expect((await renderStill(comp, { frame: 5 })).equals(await local(5))).toBe(true);
  });
});

describe("overlapping renders of one composition with a sound", { timeout: 10_000 }, () => {
  it("keeps the sound of an export when another one is aborted while it mixes", async () => {
    idleTimeout(1000);
    const server = await serve(wav);
    server.fail = "silent";
    const comp = makeComp(new Audio({ src: server.url }));
    const ac = new AbortController();
    const lost = expect(
      renderComposition(comp, { output: join(dir, "lost.mp4"), signal: ac.signal }),
    ).rejects.toThrow("render aborted");
    const kept = renderComposition(comp, { output: join(dir, "sound.mp4") });
    await vi.waitFor(() => expect(server.open).toBe(2), { timeout: 5000 });
    ac.abort();
    await lost;
    await vi.waitFor(() => expect(server.open).toBe(1));
    server.fail = null;
    expect((await kept).hasAudio).toBe(true);
  });
});

describe("a renderFrames generator that is dropped", () => {
  it.each([
    ["without a signal", undefined],
    ["with a signal that lives on", new AbortController()],
  ])("doesn't keep the composition in memory, %s", async (_name, controller) => {
    setFlagsFromString("--expose-gc");
    const gc = runInNewContext("gc") as () => void;
    async function drop() {
      const comp = makeComp();
      await renderFrames(comp, { signal: controller?.signal }).next();
      // Konva keeps every stage that isn't destroyed.
      comp.destroy();
      return new WeakRef(comp);
    }
    const comp = await drop();
    await vi.waitFor(() => {
      gc();
      expect(comp.deref() === undefined).toBe(true);
    });
    controller?.abort();
  });
});
