import { afterAll, expect, it, vi } from "vitest";

// The engine looks for this once, when it is imported.
const raf = vi.hoisted(() => {
  const spy = vi.fn(() => 1);
  globalThis.requestAnimationFrame = spy;
  globalThis.cancelAnimationFrame = () => {};
  return spy;
});

import { Composition } from "./composition.js";

afterAll(() => {
  Reflect.deleteProperty(globalThis, "requestAnimationFrame");
  Reflect.deleteProperty(globalThis, "cancelAnimationFrame");
});

/** A composition whose `play()` waits for an asset. */
function setup(id: string) {
  const comp = new Composition({ id, width: 8, height: 8, fps: 30, durationInFrames: 20 });
  let load = () => {};
  comp.registerAsset(new Promise<void>((resolve) => (load = resolve)));
  comp.play();
  expect(comp.isPlaying.get()).toBe(false);
  return { comp, load };
}

it("starts a play() that waited for an asset", async () => {
  const { comp, load } = setup("waits");
  load();
  await comp.whenReady();
  expect(comp.isPlaying.get()).toBe(true);
  comp.destroy();
});

it("doesn't start a play() that waited for an asset after a destroy", async () => {
  const { comp, load } = setup("destroyed");
  raf.mockClear();
  comp.destroy();
  load();
  await comp.whenReady();
  expect(comp.isPlaying.get()).toBe(false);
  expect(raf).not.toHaveBeenCalled();
});
