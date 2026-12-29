import "./register.js";
import { fileURLToPath } from "node:url";
import { Video } from "@smoove/media";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderStill } from "./index.js";
import { loadNodeAv } from "./software-h264.js";
import { makeComp } from "./test/media-fixtures.js";
import { MediabunnyVideoSource } from "./video-source-mediabunny.js";

// 60 fps, with a key frame every 250 frames, so most seeks decode many packets.
const clip = fileURLToPath(new URL("../../docs/src/demos/assets/sync-test-1.mp4", import.meta.url));

type Context = { sendPacket(packet: unknown): Promise<number>; freeContext(): void };

/** How many packets went to each decoder of FFmpeg. */
const sent = new Map<Context, number>();
const closed = new Set<Context>();
/** The decoders from before {@link hold}. */
let earlier: Context[] = [];
/** Holds FFmpeg at its next packet, until it is called. */
let release = () => {};
let gate: Promise<void> = Promise.resolve();

function hold(): void {
  earlier = [...sent.keys()];
  gate = new Promise((resolve) => {
    release = resolve;
  });
}

beforeEach(async () => {
  const { CodecContext } = (await loadNodeAv()) as unknown as {
    CodecContext: { prototype: Context };
  };
  const { sendPacket, freeContext } = CodecContext.prototype;
  vi.spyOn(CodecContext.prototype, "sendPacket").mockImplementation(async function (
    this: Context,
    packet,
  ) {
    sent.set(this, (sent.get(this) ?? 0) + 1);
    await gate;
    return sendPacket.call(this, packet);
  });
  vi.spyOn(CodecContext.prototype, "freeContext").mockImplementation(function (this: Context) {
    closed.add(this);
    freeContext.call(this);
  });
});

afterEach(() => {
  release();
  vi.restoreAllMocks();
});

/**
 * Resolves with the decoder of the seek since {@link hold}, once it has a packet and
 * the ones after it had time to line up.
 */
async function decoding(): Promise<Context> {
  const decoder = await vi.waitFor(() => {
    const [first] = [...sent.keys()].filter((context) => !earlier.includes(context));
    if (!first) throw new Error("nothing decodes yet");
    return first;
  });
  await new Promise((resolve) => setTimeout(resolve, 200));
  return decoder;
}

/** Let FFmpeg go on. It may only finish the packet that it had already. */
async function expectStopped(decoder: Context): Promise<void> {
  release();
  await vi.waitFor(() => expect(closed.has(decoder)).toBe(true), { timeout: 10_000 });
  expect(sent.get(decoder)).toBe(1);
}

const still = (comp: ReturnType<typeof makeComp>, frame: number, signal?: AbortSignal) =>
  renderStill(comp, { frame, signal });

describe("a seek in a local video that nothing needs any more", { timeout: 20_000 }, () => {
  it.each([
    ["seeks", true],
    ["loads", false],
  ])("stops decoding when the render is aborted while the video %s", async (_name, loaded) => {
    const video = () => new Video({ src: clip, width: 64, height: 48 });
    const comp = makeComp(video(), 0, 300);
    if (loaded) await still(comp, 0);
    hold();
    const ac = new AbortController();
    const lost = expect(still(comp, 100, ac.signal)).rejects.toThrow("render aborted");
    const decoder = await decoding();
    ac.abort();
    await lost;
    await expectStopped(decoder);

    const other = makeComp(video(), 0, 300);
    expect((await still(comp, 100)).equals(await still(other, 100))).toBe(true);
    comp.destroy();
    other.destroy();
  });

  it("stops decoding when the video is destroyed", async () => {
    const source = new MediabunnyVideoSource();
    await source.load(clip);
    hold();
    void source.seek(4);
    const decoder = await decoding();
    source.destroy();
    await expectStopped(decoder);
  });
});
