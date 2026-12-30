import { afterAll, afterEach, beforeEach, expect, it, vi } from "vitest";

// The engine looks for these once, when it is imported.
vi.hoisted(() => {
  globalThis.requestAnimationFrame = () => 1;
  globalThis.cancelAnimationFrame = () => {};
});

// Konva needs a canvas in Node.
import "konva/skia-backend";
import {
  type CaptionMap,
  Composition,
  type CompositionOptions,
  Rect,
  Sequence,
} from "@smoove/core";
import { CaptionLoader } from "./caption-loader.js";

type Props = Record<string, unknown>;

afterAll(() => {
  Reflect.deleteProperty(globalThis, "requestAnimationFrame");
  Reflect.deleteProperty(globalThis, "cancelAnimationFrame");
});

const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
const logged = vi.spyOn(console, "error").mockImplementation(() => {});
beforeEach(() => {
  vi.useFakeTimers();
  warn.mockClear();
  logged.mockClear();
});
afterEach(() => void vi.useRealTimers());

let n = 0;
function setup(options: Partial<CompositionOptions<Props>> = {}) {
  const comp = new Composition<Props>({
    id: `loader-${n++}`,
    width: 8,
    height: 8,
    fps: 30,
    durationInFrames: 20,
    ...options,
  });
  const seq = new Sequence();
  seq.add(new Rect({ width: 8, height: 8 }));
  comp.add(seq);
  const onError = vi.fn();
  return { comp, seq, onError, loader: new CaptionLoader(onError) };
}

/** A function that takes `ms`, or never ends. */
const after = <T>(ms: number, value: T) =>
  vi.fn(() => new Promise<T>((resolve) => void setTimeout(() => resolve(value), ms)));
const failAfter = (ms: number, message: string) =>
  vi.fn(() => new Promise<never>((_, no) => void setTimeout(() => no(new Error(message)), ms)));
const settle = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
const CAPTIONS: CaptionMap = { 0: "a" };

it("holds play() until the captions are there", async () => {
  const { comp, seq, loader } = setup({ captions: after(100, CAPTIONS) });
  loader.start(comp);
  comp.play();
  expect(comp.isPlaying.get()).toBe(false);
  expect(comp.isPlayPending.get()).toBe(true);
  expect(seq.visible()).toBe(true);
  await settle(100);
  expect(comp.isPlaying.get()).toBe(true);
  expect(comp.captions.get()).toHaveLength(1);
});

it("lets pause() cancel", async () => {
  const { comp, loader } = setup({ captions: after(100, CAPTIONS) });
  loader.start(comp);
  comp.play();
  comp.pause();
  await settle(100);
  expect(comp.isPlaying.get()).toBe(false);
});

it("plays without captions that take longer than 5 seconds", async () => {
  const { comp, loader, onError } = setup({ captions: after(6000, CAPTIONS) });
  loader.start(comp);
  comp.play();
  await settle(4999);
  expect(comp.isPlaying.get()).toBe(false);
  await settle(1);
  expect(comp.isPlaying.get()).toBe(true);
  expect(onError).toHaveBeenCalledTimes(1);
  expect(String(onError.mock.calls[0]?.[0])).toContain(
    "[smoove] the captions took longer than 5 seconds, so playback started without them",
  );
  await settle(1000);
  expect(comp.captions.get()).toHaveLength(1);
  expect(onError).toHaveBeenCalledTimes(1);
});

it("plays right after the captions failed", async () => {
  const { comp, loader, onError } = setup({ captions: failAfter(100, "offline") });
  loader.start(comp);
  comp.play();
  await settle(100);
  expect(comp.isPlaying.get()).toBe(true);
  expect(onError.mock.calls).toEqual([[new Error("offline")]]);
});

it("never waits for the transcript, but reports that it failed", async () => {
  const { comp, loader, onError } = setup({ transcript: failAfter(100, "offline") });
  loader.start(comp);
  comp.play();
  expect(comp.isPlaying.get()).toBe(true);
  await settle(100);
  expect(onError.mock.calls).toEqual([[new Error("offline")]]);
});

it("doesn't wait for words that are there", async () => {
  const fixed = setup({ captions: CAPTIONS });
  fixed.loader.start(fixed.comp);
  expect(fixed.comp.buffer.get()).toBe("idle");

  const early = setup({ captions: after(100, CAPTIONS) });
  void early.comp.warmUp();
  await settle(100);
  early.loader.start(early.comp);
  expect(early.comp.buffer.get()).toBe("idle");
});

it("uses a run that was started early", async () => {
  const captions = after(100, CAPTIONS);
  const { comp, loader } = setup({ captions });
  void comp.warmUp();
  await settle(50);
  loader.start(comp);
  expect(comp.isBuffering.get()).toBe(true);
  await settle(50);
  expect(comp.isBuffering.get()).toBe(false);
  expect(captions).toHaveBeenCalledTimes(1);
});

it("runs a function again that failed early", async () => {
  const captions = vi
    .fn<() => Promise<CaptionMap>>()
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValue(CAPTIONS);
  const { comp, loader, onError } = setup({ captions });
  await comp.warmUp();
  loader.start(comp);
  await settle();
  expect(comp.captions.get()).toHaveLength(1);
  expect(onError).not.toHaveBeenCalled();
});

it("follows a shorter maxWaitInSeconds", async () => {
  const short = setup({ captions: after(6000, CAPTIONS), maxWaitInSeconds: 2 });
  short.loader.start(short.comp);
  await settle(1999);
  expect(short.comp.isBuffering.get()).toBe(true);
  await settle(1);
  expect(short.comp.isBuffering.get()).toBe(false);
  expect(String(short.onError.mock.calls[0]?.[0])).toContain("2 seconds");

  const none = setup({ captions: after(6000, CAPTIONS), maxWaitInSeconds: 0 });
  none.loader.start(none.comp);
  none.comp.play();
  expect(none.comp.isPlaying.get()).toBe(true);
  await settle(6000);
  expect(none.onError).not.toHaveBeenCalled();
});

it("runs once more after the props stop changing", async () => {
  const captions = after(10, CAPTIONS);
  const { comp, loader } = setup({ captions, props: { n: 0 } });
  loader.start(comp);
  await settle(10);
  comp.play();
  for (let i = 1; i <= 5; i++) {
    comp.setProps({ n: i });
    await settle(100);
  }
  await settle(199);
  expect(captions).toHaveBeenCalledTimes(1);
  await settle(1);
  expect(captions).toHaveBeenCalledTimes(2);
  expect(comp.isBuffering.get()).toBe(false);
  expect(comp.isPlaying.get()).toBe(true);
});

it("waits for the captions of props that change right away", async () => {
  const captions = vi.fn(
    ({ props }: { props: Props }) =>
      new Promise<CaptionMap>(
        (resolve) => void setTimeout(() => resolve({ 0: String(props.name) }), 100),
      ),
  );
  const { comp, loader } = setup({ captions, props: { name: "Ada" } });
  loader.start(comp);
  comp.setProps({ name: "Grace" });
  comp.play();
  await settle(399);
  expect(comp.isPlaying.get()).toBe(false);
  await settle(1);
  expect(comp.isPlaying.get()).toBe(true);
  expect(comp.captions.get()[0]?.text).toBe("Grace");
});

it("doesn't start the 5 seconds over when props change", async () => {
  const { comp, loader } = setup({ captions: after(60_000, CAPTIONS), props: { n: 0 } });
  loader.start(comp);
  comp.play();
  await settle(4000);
  comp.setProps({ n: 1 });
  await settle(1000);
  expect(comp.isPlaying.get()).toBe(true);
});

it("reports a failure once when the props are replaced by equal ones", async () => {
  const { comp, loader, onError } = setup({
    captions: failAfter(1000, "offline"),
    props: { n: 1 },
  });
  loader.start(comp);
  comp.setProps({ n: 1 });
  await settle(1000);
  expect(onError).toHaveBeenCalledTimes(1);
});

it("does nothing more after stop()", async () => {
  const captions = failAfter(1000, "offline");
  const { comp, loader, onError } = setup({ captions, props: { n: 1 } });
  loader.start(comp);
  comp.setProps({ n: 2 });
  loader.stop();
  await settle();
  expect(comp.isBuffering.get()).toBe(false);
  // Only the function's own timer.
  expect(vi.getTimerCount()).toBe(1);
  comp.setProps({ n: 3 });
  await settle(10_000);
  expect(captions).toHaveBeenCalledTimes(1);
  expect(onError).not.toHaveBeenCalled();
  expect(warn).not.toHaveBeenCalled();
});

it("reports once when the same composition starts again during a run", async () => {
  const { comp, loader, onError } = setup({ captions: failAfter(1000, "offline") });
  loader.start(comp);
  loader.stop();
  loader.start(comp);
  await settle(1000);
  expect(onError).toHaveBeenCalledTimes(1);
});

it("says nothing about a composition that is destroyed during the wait", async () => {
  const { comp, loader, onError } = setup({ captions: after(1000, CAPTIONS) });
  loader.start(comp);
  comp.destroy();
  await settle(10_000);
  expect(onError).not.toHaveBeenCalled();
});
