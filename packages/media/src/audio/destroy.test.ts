import { type AudioSource, Composition, Sequence } from "@smoove/core";
import { afterAll, afterEach, beforeEach, expect, it, onTestFinished, vi } from "vitest";

// The engine looks for this once, when it is imported.
vi.hoisted(() => {
  globalThis.requestAnimationFrame = () => 1;
  globalThis.cancelAnimationFrame = () => {};
});

import { stuckServer } from "../test/stuck-server.js";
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

/** A preview that waits for the envelope of a sound whose server never answers. */
async function setup(id: string) {
  const server = await stuckServer("silent");
  onTestFinished(() => server.close());
  const comp = new Composition({
    id,
    width: 8,
    height: 8,
    fps: 30,
    durationInFrames: 20,
    mode: "preview",
  });
  const seq = new Sequence();
  const audio = new Audio({ src: server.url, introspect: true, sourceFactory: pendingSource });
  seq.add(audio);
  comp.add(seq);
  comp.setFrame(1);
  expect(comp.buffer.get()).toBe("buffering");
  await vi.waitFor(() => expect(server.open).toBe(1));
  return { comp, audio, server };
}
const settled = () => new Promise((resolve) => setTimeout(resolve, 5));

it("lets the preview go on when a sound is destroyed while it decodes", async () => {
  const { comp, audio, server } = await setup("audio");
  comp.play();
  audio.destroy();
  await settled();
  expect(comp.buffer.get()).toBe("ready");
  expect(comp.isPlaying.get()).toBe(true);
  await vi.waitFor(() => expect(server.open).toBe(0));
  comp.destroy();
});

it("doesn't play a composition that was destroyed while its sound decodes", async () => {
  const { comp, server } = await setup("comp");
  comp.play();
  comp.destroy();
  await vi.waitFor(() => expect(server.open).toBe(0));
  await settled();
  expect(comp.isPlaying.get()).toBe(false);
});
