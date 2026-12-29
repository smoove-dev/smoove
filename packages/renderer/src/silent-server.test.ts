import "./register.js";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { PassThrough } from "node:stream";
import { fileURLToPath } from "node:url";
import { Audio, Video } from "@smoove/media";
import { AudioSampleSink } from "mediabunny";
import { afterAll, beforeAll, describe, expect, it, onTestFinished, vi } from "vitest";
import { mixAudio } from "./audio-mix.js";
import { renderComposition, renderFrames, renderStill, renderToStream } from "./index.js";
import { MediaInput } from "./media-input-source.js";
import { type FlakyServer, flakyServer } from "./test/flaky-server.js";
import { makeComp, writeWav } from "./test/media-fixtures.js";

const clip = fileURLToPath(new URL("../../docs/src/demos/assets/sync-test-1.mp4", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "smoove-silent-"));
const wav = join(dir, "tone.wav");
const crash = vi.fn();
const usual = MediaInput.idleTimeout;

// Node exits on an unhandled rejection, so none of these may cause one.
beforeAll(() => {
  writeWav(wav, 60);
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

async function serve(file: string): Promise<FlakyServer> {
  const server = await flakyServer(file);
  onTestFinished(() => server.close());
  return server;
}

/** Give up on a silent server after `ms`, for one test. */
function idleTimeout(ms: number): void {
  MediaInput.idleTimeout = ms;
  onTestFinished(() => {
    MediaInput.idleTimeout = usual;
  });
}

const sound = (src: string) => ({
  id: "a",
  src,
  startFrame: 0,
  endFrame: 1799,
  mediaInSeconds: 0,
  playbackRate: 1,
  volume: 1,
});

describe("a media server that goes silent", () => {
  it("fails the frame when the server never answers", async () => {
    idleTimeout(200);
    const server = await serve(clip);
    server.fail = "silent";
    const frame = renderStill(makeComp(video(server.url)), { frame: 0 });
    await expect(frame).rejects.toThrow(
      `can't read ${server.url}: the server sent nothing for 0.2 seconds`,
    );
    expect(server.requests).toBe(4);
    await vi.waitFor(() => expect(server.open).toBe(0));
  });

  it("fails the frame when the server stops in the middle of the file", async () => {
    const server = await serve(clip);
    idleTimeout(200);
    const comp = makeComp(video(server.url), 0, 600);
    await comp.renderFrame(0);
    server.failAfter(64 * 1024, "silent");
    await expect(comp.renderFrame(500)).rejects.toThrow("the server sent nothing for 0.2 seconds");
    await vi.waitFor(() => expect(server.open).toBe(0));

    // Once the server is back, so is the frame.
    server.failAfter(Number.POSITIVE_INFINITY, "silent");
    server.fail = null;
    const recovered = await renderStill(comp, { frame: 500 });
    const local = await renderStill(makeComp(video(clip), 0, 600), { frame: 500 });
    expect(recovered.equals(local)).toBe(true);
  });

  it("asks again, and goes on when the server answers", async () => {
    idleTimeout(200);
    const server = await serve(clip);
    server.fail = "silent";
    const frame = renderStill(makeComp(video(server.url)), { frame: 0 });
    await vi.waitFor(() => expect(server.requests).toBe(2), { timeout: 3000 });
    server.fail = null;
    await frame;
  });

  it("fails the mix when a sound's server goes silent", async () => {
    idleTimeout(200);
    const server = await serve(wav);
    server.failAfter(1024 * 1024, "silent");
    await expect(mixAudio([sound(server.url)], 30, 60)).rejects.toThrow("the server sent nothing");
  });
});

/** The answer to one request, as Mediabunny gets it. */
async function answer(server: FlakyServer) {
  const media = new MediaInput(server.url);
  onTestFinished(() => media.dispose());
  const { body } = await media._fetch(server.url, { headers: { Range: "bytes=0-" } });
  return { media, reader: (body as ReadableStream<Uint8Array>).getReader() };
}

describe("a server that isn't silent", () => {
  it("doesn't count the time in which nothing here reads", async () => {
    idleTimeout(100);
    const server = await serve(clip);
    const { reader } = await answer(server);
    for (let i = 0; i < 3; i++) {
      await wait(300);
      const { value } = await reader.read();
      expect(value?.length).toBeGreaterThan(0);
    }
    // The same connection does time out once we wait for it.
    server.fail = "silent";
    const rest = async () => {
      while (!(await reader.read()).done);
    };
    await expect(rest()).rejects.toThrow("the server sent nothing");
  });

  it("doesn't count the time in which this process is busy", async () => {
    idleTimeout(100);
    const server = await serve(clip);
    server.pause = 40;
    const { reader } = await answer(server);
    for (let busy = 0; busy < 5; ) {
      let waiting = true;
      const read = reader.read().finally(() => {
        waiting = false;
      });
      await wait(5);
      // Only a read that still waits for data can time out.
      if (waiting) {
        busy++;
        const until = performance.now() + 150;
        while (performance.now() < until);
      }
      expect((await read).value?.length).toBeGreaterThan(0);
    }
  });

  it("waits for a slow server that keeps sending", async () => {
    const server = await serve(clip);
    server.pause = 60;
    idleTimeout(300);
    const { reader } = await answer(server);
    const started = Date.now();
    while (Date.now() - started < 1000) await reader.read();
    expect(server.requests).toBe(1);
  });

  it("reads a sound whose samples are taken slowly", async () => {
    idleTimeout(100);
    const server = await serve(wav);
    const media = new MediaInput(server.url);
    onTestFinished(() => media.dispose());
    const track = await media.wait(media.input.getPrimaryAudioTrack());
    if (!track) throw new Error("no track");
    let samples = 0;
    for await (const sample of media.each(new AudioSampleSink(track).samples())) {
      sample.close();
      if (samples++ < 4) await wait(250);
    }
    expect(samples).toBeGreaterThan(4);
  });
});

// With the usual limit, so only the abort can end these in time.
describe("cancelling while the server is silent", { timeout: 5000 }, () => {
  /** Abort once a request hangs, and check that it ends and isn't sent again. */
  async function cancel(server: FlakyServer, render: (signal: AbortSignal) => Promise<unknown>) {
    const ac = new AbortController();
    const done = expect(render(ac.signal)).rejects.toThrow("render aborted");
    await vi.waitFor(() => expect(server.open).toBeGreaterThan(0), { timeout: 3000 });
    await wait(200);
    ac.abort();
    await done;
    await vi.waitFor(() => expect(server.open).toBe(0));
    const { requests } = server;
    await wait(300);
    expect(server.requests).toBe(requests);
  }

  const all = async (frames: AsyncIterable<unknown>) => {
    for await (const _ of frames);
  };
  const output = join(dir, "out.mp4");

  it.each([
    ["renderStill", (comp, signal) => renderStill(comp, { frame: 5, signal })],
    ["renderFrames", (comp, signal) => all(renderFrames(comp, { signal }))],
    ["renderComposition", (comp, signal) => renderComposition(comp, { output, signal })],
    [
      "renderToStream",
      (comp, signal) => {
        const { stream, done } = renderToStream(comp, { signal });
        stream.on("error", () => {}).resume();
        return done;
      },
    ],
  ] as [
    string,
    (comp: ReturnType<typeof makeComp>, signal: AbortSignal) => Promise<unknown>,
  ][])("ends %s before the first answer, and the composition still works", async (_name, render) => {
    const server = await serve(clip);
    server.fail = "silent";
    const comp = makeComp(video(server.url));
    await cancel(server, (signal) => render(comp, signal));
    server.fail = null;
    const recovered = await renderStill(comp, { frame: 5 });
    expect(recovered.equals(await renderStill(makeComp(video(clip)), { frame: 5 }))).toBe(true);
  });

  it("ends a render in the middle of the file, and the composition still works", async () => {
    const server = await serve(clip);
    const comp = makeComp(video(server.url), 0, 600);
    await comp.renderFrame(0);
    server.failAfter(64 * 1024, "silent");
    await cancel(server, (signal) => renderStill(comp, { frame: 500, signal }));
    server.failAfter(Number.POSITIVE_INFINITY, "silent");
    server.fail = null;
    const recovered = await renderStill(comp, { frame: 500 });
    const local = await renderStill(makeComp(video(clip), 0, 600), { frame: 500 });
    expect(recovered.equals(local)).toBe(true);
  });

  it("ends the request of a video that isn't on screen yet", async () => {
    const server = await serve(clip);
    server.fail = "silent";
    const comp = makeComp(video(server.url), 10);
    const ac = new AbortController();
    const frames = renderFrames(comp, { signal: ac.signal });
    await frames.next();
    await vi.waitFor(() => expect(server.open).toBe(1));
    ac.abort();
    await expect(frames.next()).rejects.toThrow("render aborted");
    await vi.waitFor(() => expect(server.open).toBe(0));
  });

  it("ends that request too when the loop over the frames stops", async () => {
    const server = await serve(clip);
    server.fail = "silent";
    const ac = new AbortController();
    for await (const _ of renderFrames(makeComp(video(server.url), 10), { signal: ac.signal })) {
      await vi.waitFor(() => expect(server.open).toBe(1));
      ac.abort();
      break;
    }
    await vi.waitFor(() => expect(server.open).toBe(0));
  });

  it("can render the same frame again at once after an abort during a seek", async () => {
    const comp = makeComp(video(clip));
    await comp.renderFrame(0);
    for (const frame of [14, 5, 10]) {
      const ac = new AbortController();
      const first = renderStill(comp, { frame, signal: ac.signal });
      await new Promise((resolve) => setImmediate(resolve));
      ac.abort();
      await first.then(
        () => expect.unreachable(),
        () => {},
      );
      await renderStill(comp, { frame });
    }
  });

  it("can render the same frame again at once after an abort during the load", async () => {
    const server = await serve(clip);
    for (const ms of [0, 5, 20]) {
      const comp = makeComp(video(server.url));
      const ac = new AbortController();
      const first = renderStill(comp, { frame: 5, signal: ac.signal });
      await wait(ms);
      ac.abort();
      await first.then(
        () => {},
        () => {},
      );
      await renderStill(comp, { frame: 5 });
    }
  });

  it("ends renderToStream while nobody reads the stream", async () => {
    const ac = new AbortController();
    const { stream, done } = renderToStream(makeComp(), { signal: ac.signal });
    stream.on("error", () => {});
    // Almost full, so the first thing the render writes has to wait for a reader.
    (stream as PassThrough).write(Buffer.alloc(stream.readableHighWaterMark - 1));
    const waits = () => (stream as PassThrough).writableLength > 0;
    await vi.waitFor(() => expect(waits()).toBe(true), { timeout: 4000 });
    await wait(200);
    expect(waits()).toBe(true);
    ac.abort();
    await expect(done).rejects.toThrow("render aborted");
  });

  it("forgets a request that Mediabunny ends itself", async () => {
    const server = await serve(clip);
    const media = new MediaInput(server.url);
    onTestFinished(() => media.dispose());
    const ac = new AbortController();
    await media._fetch(server.url, { signal: ac.signal });
    expect(media["_requests"].size).toBe(1);
    ac.abort();
    expect(media["_requests"].size).toBe(0);
  });

  it("ends a render that waits for its sound", async () => {
    const server = await serve(wav);
    server.fail = "silent";
    const comp = makeComp(new Audio({ src: server.url }));
    await cancel(server, (signal) => renderComposition(comp, { output, signal }));
  });

  it("does nothing when the signal is aborted already", async () => {
    const signal = AbortSignal.abort();
    await expect(renderStill(makeComp(), { frame: 0, signal })).rejects.toThrow("render aborted");
    await expect(mixAudio([sound(wav)], 30, 60, 0, signal)).rejects.toThrow("render aborted");
  });

  it("ends the request of a video that is destroyed", async () => {
    const server = await serve(clip);
    server.fail = "silent";
    const node = video(server.url);
    await vi.waitFor(() => expect(server.open).toBe(1), { timeout: 3000 });
    node.destroy();
    await vi.waitFor(() => expect(server.open).toBe(0));
    await wait(200);
    expect(server.requests).toBe(1);
  });
});
