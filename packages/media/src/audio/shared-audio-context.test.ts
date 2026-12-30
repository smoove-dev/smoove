import { type AudioSource, Composition, Sequence } from "@smoove/core";
import { beforeEach, expect, it, vi } from "vitest";
import { Audio } from "./index.js";
import { getSharedAudioContext } from "./shared-audio-context.js";

/** The part of a browser's `AudioContext` that a preview needs. */
class FakeAudioContext {
  static open = 0;
  readonly destination = {};
  constructor() {
    FakeAudioContext.open++;
  }
  createGain() {
    return { connect: () => {}, disconnect: () => {}, gain: { value: 1 } };
  }
  async close(): Promise<void> {
    FakeAudioContext.open--;
  }
}

beforeEach(() => {
  FakeAudioContext.open = 0;
  vi.stubGlobal("AudioContext", FakeAudioContext);
  return () => vi.unstubAllGlobals();
});

function silentSource(): AudioSource {
  const noop = () => {};
  return {
    load: () => Promise.resolve(),
    duration: 1,
    currentTime: 0,
    isReady: true,
    seek: () => Promise.resolve(),
    play: () => Promise.resolve(),
    pause: noop,
    setMuted: noop,
    setVolume: noop,
    setPlaybackRate: noop,
    onReady: () => noop,
    destroy: noop,
  };
}

/** A preview with two sounds, whose audio context is open. */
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
  const sounds = [1, 2].map(() => new Audio({ src: "a.mp3", sourceFactory: silentSource }));
  for (const sound of sounds) seq.add(sound);
  comp.add(seq);
  comp.setFrame(1);
  expect(getSharedAudioContext(comp).context).not.toBeNull();
  expect(FakeAudioContext.open).toBe(1);
  return { comp, sounds };
}

it("closes the audio context of a destroyed composition", () => {
  const { comp } = setup("destroyed");
  comp.destroy();
  expect(FakeAudioContext.open).toBe(0);
});

it("closes it when the composition was suspended first", () => {
  const { comp } = setup("suspended");
  comp.suspend();
  expect(FakeAudioContext.open).toBe(1);
  comp.destroy();
  expect(FakeAudioContext.open).toBe(0);
});

it("keeps it while another sound uses it", () => {
  const { comp, sounds } = setup("shared");
  sounds[0]?.destroy();
  expect(FakeAudioContext.open).toBe(1);
  sounds[1]?.destroy();
  expect(FakeAudioContext.open).toBe(0);
  comp.destroy();
});
