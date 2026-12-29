import "./register.js";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { Image, Sequence } from "@smoove/core";
import { Audio, Video } from "@smoove/media";
import type Konva from "konva";
import { Canvas } from "skia-canvas";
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

describe("a render that doesn't show the media of an aborted one", { timeout: 10_000 }, () => {
  const png = join(dir, "dot.png");
  beforeAll(() => writeFileSync(png, new Canvas(8, 8).toBufferSync("png")));

  it.each([
    ["video", () => serve(clip), video],
    ["image", () => serve(png), (src: string) => new Image({ src, width: 64, height: 48 })],
  ])("draws its next frame at once when the %s's server is silent", async (_name, start, node) => {
    const server = await start();
    server.fail = "silent";
    const comp = makeComp(node(server.url), 10);
    const others = renderFrames(comp);
    await others.next();
    const ac = new AbortController();
    const lost = expect(renderStill(comp, { frame: 12, signal: ac.signal })).rejects.toThrow(
      "render aborted",
    );
    await vi.waitFor(() => expect(server.open).toBe(1));
    ac.abort();
    await lost;
    const next = await Promise.race([others.next(), wait(1000)]);
    expect(next).toMatchObject({ value: { frame: 1 } });
    await others.return(undefined);
  });

  it("goes on when the frame it draws started before the abort", async () => {
    const server = await serve(clip);
    server.fail = "silent";
    const comp = makeComp(video(server.url), 10);
    const others = renderFrames(comp);
    const ac = new AbortController();
    const lost = expect(renderStill(comp, { frame: 12, signal: ac.signal })).rejects.toThrow(
      "render aborted",
    );
    await vi.waitFor(() => expect(server.open).toBe(1));
    const next = others.next();
    // Drawn by now, and waiting for the hold of the still.
    await wait(50);
    ac.abort();
    await lost;
    expect(await Promise.race([next, wait(1000)])).toMatchObject({ value: { frame: 0 } });
    await others.return(undefined);
  });

  it("doesn't fail for the video of stills that were aborted", async () => {
    idleTimeout(100);
    const server = await serve(clip);
    server.fail = "silent";
    const comp = makeComp(video(server.url), 10);
    const others = renderFrames(comp);
    await others.next();
    let drawn = 1;
    // Longer than the four requests after which the video fails to load.
    for (const until = Date.now() + 5000; Date.now() < until && drawn < 9; drawn++) {
      const ac = new AbortController();
      const lost = expect(renderStill(comp, { frame: 12, signal: ac.signal })).rejects.toThrow(
        "render aborted",
      );
      await wait(300);
      ac.abort();
      await lost;
      expect(await others.next()).toMatchObject({ value: { frame: drawn } });
    }
    expect(drawn).toBe(9);
    await others.return(undefined);
  });

  describe("whose video is broken", () => {
    const missing = join(dir, "missing.mp4");

    /** Shows `early` on the first ten frames, and all of `late` after that. */
    function scenes(early: string, late: string[]) {
      const comp = makeComp();
      const first = new Sequence({ from: 0, durationInFrames: 10 });
      first.add(video(early));
      const second = new Sequence({ from: 10, durationInFrames: 5 });
      for (const src of late) second.add(video(src));
      comp.add(first, second);
      return comp;
    }

    /** Abort a still of frame 12 once its broken video has failed. */
    async function abortBroken(comp: ReturnType<typeof scenes>): Promise<void> {
      const ac = new AbortController();
      const lost = expect(renderStill(comp, { frame: 12, signal: ac.signal })).rejects.toThrow(
        "render aborted",
      );
      await wait(200);
      ac.abort();
      await lost;
    }

    it("doesn't fail for it while it waits for its own video", async () => {
      idleTimeout(400);
      const server = await serve(clip);
      server.fail = "silent";
      const comp = scenes(server.url, [missing]);
      const kept = renderStill(comp, { frame: 5 });
      await vi.waitFor(() => expect(server.open).toBe(1));
      await abortBroken(comp);
      server.fail = null;
      expect(await kept).toBeInstanceOf(Buffer);
    });

    it("doesn't fail for it when only another video of that frame was still loading", async () => {
      const server = await serve(clip);
      server.fail = "silent";
      const comp = scenes(clip, [server.url, missing]);
      const kept = renderStill(comp, { frame: 5 });
      await abortBroken(comp);
      expect(await kept).toBeInstanceOf(Buffer);
    });

    it("still fails when it shows that video too", async () => {
      const server = await serve(clip);
      server.fail = "silent";
      const comp = scenes(clip, [server.url, missing]);
      const others = expect(renderStill(comp, { frame: 12 })).rejects.toThrow("missing.mp4");
      await abortBroken(comp);
      await comp.find((node: Konva.Node) => node instanceof Video)[1]?.destroy();
      await others;
    });
  });

  it("goes on when the other one is aborted while its frame is drawn", async () => {
    const server = await serve(clip);
    server.fail = "silent";
    const comp = makeComp(video(server.url), 10);
    const others = renderFrames(comp);
    await others.next();
    const ac = new AbortController();
    comp.on("time", ({ frame }) => {
      if (frame === 12) ac.abort();
    });
    const lost = renderStill(comp, { frame: 12, signal: ac.signal }).catch(String);
    expect(await Promise.race([lost, wait(1000)])).toContain("render aborted");
    const next = await Promise.race([others.next(), wait(1000)]);
    expect(next).toMatchObject({ value: { frame: 1 } });
    await others.return(undefined);
  });

  it("still waits for that video once it shows it", async () => {
    const server = await serve(clip);
    server.pause = 20;
    const comp = makeComp(video(server.url), 1);
    const others = renderFrames(comp);
    await others.next();
    const ac = new AbortController();
    const lost = expect(renderStill(comp, { frame: 12, signal: ac.signal })).rejects.toThrow(
      "render aborted",
    );
    await vi.waitFor(() => expect(server.open).toBe(1));
    ac.abort();
    await lost;
    const { value } = await others.next();
    const expected = renderFrames(makeComp(video(clip), 1), { range: { from: 1, to: 1 } });
    expect(value?.data.equals((await expected.next()).value?.data as Buffer)).toBe(true);
    await expected.return(undefined);
    await others.return(undefined);
  });

  it("still waits for a hold of your own that only the aborted frame made", async () => {
    const comp = makeComp();
    let load: (() => void) | null = null;
    comp.on("time", () => {
      if (load) return;
      const handle = comp.delayRender("data for every frame");
      load = () => comp.continueRender(handle);
    });
    const ac = new AbortController();
    const lost = expect(renderStill(comp, { frame: 1, signal: ac.signal })).rejects.toThrow(
      "render aborted",
    );
    const kept = renderStill(comp, { frame: 2 });
    ac.abort();
    await lost;
    expect(await Promise.race([kept, wait(200)])).toBeUndefined();
    (load as unknown as () => void)();
    expect(await kept).toBeInstanceOf(Buffer);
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

  it("no longer counts as running once it is garbage", async () => {
    setFlagsFromString("--expose-gc");
    const gc = runInNewContext("gc") as () => void;
    const server = await serve(clip);
    server.fail = "silent";
    const comp = makeComp(video(server.url), 10);
    await (async () => void (await renderFrames(comp).next()))();
    const ac = new AbortController();
    const others = renderFrames(comp, { signal: ac.signal });
    await others.next();
    await vi.waitFor(() => expect(server.open).toBe(1));
    ac.abort();
    await expect(others.next()).rejects.toThrow("render aborted");
    await vi.waitFor(() => {
      gc();
      expect(server.open).toBe(0);
    });
  });
});
