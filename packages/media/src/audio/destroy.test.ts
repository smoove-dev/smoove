import { type AudioSource, Composition, Sequence } from "@smoove/core";
import { afterAll, afterEach, beforeEach, expect, it, vi } from "vitest";

// The engine looks for this once, when it is imported.
vi.hoisted(() => {
  globalThis.requestAnimationFrame = () => 1;
  globalThis.cancelAnimationFrame = () => {};
});
// A decode that never ends, as when the server is gone.
const signals: Array<AbortSignal | undefined> = [];
vi.mock("./envelope.js", async (original) => ({
  ...(await original<typeof import("./envelope.js")>()),
  buildEnvelope: (_src: string, opts?: { signal?: AbortSignal }) => {
    signals.push(opts?.signal);
    return new Promise(() => {});
  },
}));

import { Audio } from "./index.js";

const errors = vi.spyOn(console, "error");
beforeEach(() => void errors.mockClear());
afterEach(() => expect(errors).not.toHaveBeenCalled());
afterAll(() => {
  errors.mockRestore();
  Reflect.deleteProperty(globalThis, "requestAnimationFrame");
  Reflect.deleteProperty(globalThis, "cancelAnimationFrame");
});

/** A source that never loads, and rejects its load on destroy like the real ones. */
function pendingSource(): AudioSource {
  const noop = () => {};
  let fail: (err: Error) => void = noop;
  return {
    load: () => new Promise((_, reject) => (fail = reject)),
    duration: 0,
    currentTime: 0,
    isReady: false,
    seek: () => Promise.resolve(),
    play: () => Promise.resolve(),
    pause: noop,
    setMuted: noop,
    setVolume: noop,
    setPlaybackRate: noop,
    onReady: () => noop,
    destroy: () => fail(new Error("Input has been disposed.")),
  };
}

/** A preview that waits for the sound's envelope. */
function setup(id: string) {
  const comp = new Composition({
    id,
    width: 8,
    height: 8,
    fps: 30,
    durationInFrames: 20,
    mode: "preview",
  });
  const seq = new Sequence();
  const audio = new Audio({ src: "tone.wav", introspect: true, sourceFactory: pendingSource });
  seq.add(audio);
  comp.add(seq);
  comp.setFrame(1);
  expect(comp.buffer.get()).toBe("buffering");
  return { comp, audio };
}
const settled = () => new Promise((resolve) => setTimeout(resolve, 5));

it("lets the preview go on when a sound is destroyed while it decodes", async () => {
  const { comp, audio } = setup("audio");
  comp.play();
  audio.destroy();
  await settled();
  expect(comp.buffer.get()).toBe("ready");
  expect(comp.isPlaying.get()).toBe(true);
  expect(signals.at(-1)?.aborted).toBe(true);
  comp.destroy();
});

it("doesn't play a composition that was destroyed while its sound decodes", async () => {
  const { comp } = setup("comp");
  comp.play();
  comp.destroy();
  await settled();
  expect(comp.isPlaying.get()).toBe(false);
});
