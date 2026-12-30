import Konva from "konva";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CaptionMap } from "./captions.js";
import { Composition, type CompositionOptions } from "./composition.js";
import { Marker, type ScenePlacement } from "./marker.js";

type Props = Record<string, unknown>;

let n = 0;
function setup(options: Partial<CompositionOptions<Props>> = {}): Composition<Props> {
  return new Composition<Props>({
    id: `captions-${n++}`,
    width: 8,
    height: 8,
    fps: 30,
    durationInFrames: 180,
    ...options,
  });
}

/** A promise that ends when the test says so. */
function pending<T>() {
  let resolve: (value: T) => void = () => {};
  let reject: (error: unknown) => void = () => {};
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

const error = vi.spyOn(console, "error").mockImplementation(() => {});
beforeEach(() => void error.mockClear());
afterEach(() => void vi.useRealTimers());

describe("fixed captions", () => {
  it("show from their frame until the next one", () => {
    const comp = setup({
      captions: { 0: "Meet smoove", 60: "Make videos with code", 120: "" },
    });
    expect(comp.captions.get()).toEqual([
      { from: 0, to: 60, text: "Meet smoove" },
      { from: 60, to: 120, text: "Make videos with code" },
    ]);
  });

  it("end with the composition, and ignore what starts after it", () => {
    const comp = setup({ captions: { 60: "b", 0: "a", 180: "c", 500: "d" } });
    expect(comp.captions.get()).toEqual([
      { from: 0, to: 60, text: "a" },
      { from: 60, to: 180, text: "b" },
    ]);
  });

  it("clear the screen with only spaces, and before the first key", () => {
    const comp = setup({ captions: { 30: "a", 40: "  \n" } });
    expect(comp.captions.get()).toEqual([{ from: 30, to: 40, text: "a" }]);
  });

  it.each(["-1", "59.94", "abc", "01"])("refuse the key %s", (key) => {
    const stages = Konva.stages.length;
    expect(() => setup({ captions: { [key]: "a" } as CaptionMap })).toThrow(`"${key}"`);
    expect(Konva.stages.length).toBe(stages);
  });

  it("explain a time that was calculated", () => {
    expect(() => setup({ captions: { [29.97 * 2]: "a" } })).toThrow(
      'Composition: "59.94" is not a frame. Caption keys are whole frame numbers, zero or more. Use Math.round() for a time you calculate.',
    );
  });

  it("refuse a value that isn't text, and captions that aren't an object", () => {
    expect(() => setup({ captions: { 30: 5 } as unknown as CaptionMap })).toThrow("30");
    for (const bad of [null, "a", ["a"]]) {
      expect(() => setup({ captions: bad as unknown as CaptionMap })).toThrow("captions");
    }
  });

  it("resolve a duration that is a marker only when they are read", () => {
    let placed: ScenePlacement | null = null;
    const marker = new Marker({
      _kmResolveMarker: () => {
        if (!placed) throw new Error("not placed yet");
        return placed;
      },
    });
    const comp = setup({ captions: { 0: "a" }, durationInFrames: marker.end });
    placed = { from: 0, end: 90, settled: 0 };
    expect(comp.captions.get()).toEqual([{ from: 0, to: 90, text: "a" }]);
  });

  it("are the same array until they change", () => {
    const comp = setup({ captions: { 0: "a" } });
    expect(comp.captions.get()).toBe(comp.captions.get());
    expect(setup().captions.get()).toEqual([]);
  });
});

describe("a fixed transcript", () => {
  it("is the text, and null without the field", () => {
    expect(setup({ transcript: "Hello." }).transcript.get()).toBe("Hello.");
    expect(setup({ transcript: "" }).transcript.get()).toBe("");
    expect(setup().transcript.get()).toBeNull();
    expect(() => setup({ transcript: 5 as unknown as string })).toThrow("transcript");
  });

  it("stays out of what Konva keeps, like the captions", () => {
    const attrs = setup({ transcript: "a", captions: { 0: "a" } }).getAttrs();
    expect(attrs).not.toHaveProperty("transcript");
    expect(attrs).not.toHaveProperty("captions");
  });

  it("needs no warm-up", () => {
    const comp = setup({ transcript: "a", captions: { 0: "a" } });
    expect(comp._kmWarmUp()).toEqual({ captions: null, transcript: null });
  });
});

describe("warmUp", () => {
  it("runs the functions with the props, and keeps the results", async () => {
    const captions = vi.fn(async () => ({ 0: "Hi Ada" }));
    const transcript = vi.fn(async () => "Hi Ada.");
    const props = { name: "Ada" };
    const comp = setup({ props, captions, transcript });
    expect(comp.captions.get()).toEqual([]);
    expect(comp.transcript.get()).toBeNull();
    await comp.warmUp();
    expect(captions).toHaveBeenCalledWith({ props, fps: 30, durationInFrames: 180 });
    expect(transcript).toHaveBeenCalledWith({ props, fps: 30, durationInFrames: 180 });
    expect(comp.captions.get()).toEqual([{ from: 0, to: 180, text: "Hi Ada" }]);
    expect(comp.transcript.get()).toBe("Hi Ada.");
  });

  it("has the result of a function that isn't async right away", () => {
    const comp = setup({ captions: () => ({ 0: "a" }), transcript: () => "b" });
    expect(comp._kmWarmUp()).toEqual({ captions: null, transcript: null });
    expect(comp.captions.get()).toHaveLength(1);
    expect(comp.transcript.get()).toBe("b");
  });

  it("runs once for the same props", async () => {
    const run = pending<CaptionMap>();
    const captions = vi.fn(() => run.promise);
    const props = { name: "Ada" };
    const comp = setup({ props, captions });
    const first = comp.warmUp();
    const second = comp.warmUp();
    comp.setProps({ ...props });
    const third = comp.warmUp();
    run.resolve({ 0: "a" });
    await Promise.all([first, second, third]);
    await comp.warmUp();
    expect(captions).toHaveBeenCalledTimes(1);
  });

  it("runs again for new props, but only when asked", async () => {
    const captions = vi.fn(async ({ props }: { props: Props }) => ({ 0: String(props.name) }));
    const transcript = vi.fn(async () => "a");
    const comp = setup({ props: { name: "Ada" }, captions, transcript });
    await comp.warmUp();
    comp.setProps({ name: "Grace" });
    expect(captions).toHaveBeenCalledTimes(1);
    const next = comp.warmUp();
    expect(comp.captions.get()[0]?.text).toBe("Ada");
    await next;
    expect(comp.captions.get()[0]?.text).toBe("Grace");
    expect(transcript).toHaveBeenCalledTimes(2);
  });

  it.each([
    "resolve",
    "reject",
  ] as const)("ignores an older run that ends last (%s)", async (how) => {
    const old = pending<string>();
    const transcript = vi
      .fn<() => Promise<string>>()
      .mockReturnValueOnce(old.promise)
      .mockResolvedValue("new");
    const comp = setup({ props: { a: 1 }, transcript });
    const first = comp.warmUp();
    comp.setProps({ a: 2 });
    await comp.warmUp();
    if (how === "resolve") old.resolve("old");
    else old.reject(new Error("old"));
    await first;
    expect(comp.transcript.get()).toBe("new");
    expect(error).not.toHaveBeenCalled();
  });

  it("logs a function that failed, and runs only that one again", async () => {
    const captions = vi
      .fn<() => Promise<CaptionMap>>()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue({ 0: "a" });
    const transcript = vi.fn(async () => "b");
    const comp = setup({ captions, transcript });
    await comp.warmUp();
    expect(error).toHaveBeenCalledTimes(1);
    expect(comp.captions.get()).toEqual([]);
    expect(comp.transcript.get()).toBe("b");
    await comp.warmUp();
    expect(comp.captions.get()).toHaveLength(1);
    expect(captions).toHaveBeenCalledTimes(2);
    expect(transcript).toHaveBeenCalledTimes(1);
  });

  it("removes the old words when the run for new props fails", async () => {
    const fail = ({ props }: { props: Props }) => {
      if (props.bad) throw new Error("bad props");
    };
    const comp = setup({
      captions: (info) => {
        fail(info);
        return { 0: "a" };
      },
      transcript: async (info) => {
        fail(info);
        return "a";
      },
    });
    await comp.warmUp();
    comp.setProps({ bad: true });
    await comp.warmUp();
    expect(comp.captions.get()).toEqual([]);
    expect(comp.transcript.get()).toBeNull();
    expect(error).toHaveBeenCalledTimes(2);
  });

  it("treats a wrong result as a failure", async () => {
    for (const wrong of [{ "59.94": "a" }, "a", undefined]) {
      const comp = setup({ captions: (async () => wrong) as unknown as () => CaptionMap });
      await expect(comp._kmWarmUp().captions).rejects.toThrow("Composition");
    }
    const comp = setup({ transcript: (() => 5) as unknown as () => string });
    await expect(comp._kmWarmUp().transcript).rejects.toThrow("transcript");
    expect(error).toHaveBeenCalledTimes(4);
  });

  it("does nothing after destroy()", async () => {
    const run = pending<CaptionMap>();
    const captions = vi.fn(() => run.promise);
    const failing = pending<string>();
    const comp = setup({ captions, transcript: () => failing.promise });
    const done = comp.warmUp();
    comp.destroy();
    run.resolve({ 0: "a" });
    failing.reject(new Error("late"));
    await done;
    expect(comp.captions.get()).toEqual([]);
    expect(error).not.toHaveBeenCalled();
    await comp.warmUp();
    expect(captions).toHaveBeenCalledTimes(1);
  });

  it("never holds playback by itself", async () => {
    const comp = setup({ captions: () => new Promise<CaptionMap>(() => {}) });
    void comp.warmUp();
    expect(comp.isBuffering.get()).toBe(false);
    await comp.whenReady();
  });

  it("tells the check whether the author wrote any words", () => {
    const never = vi.fn(() => "a");
    expect(setup()._kmHasWords).toBe(false);
    expect(setup({ transcript: "" })._kmHasWords).toBe(true);
    expect(setup({ captions: { 0: "a" } })._kmHasWords).toBe(true);
    expect(setup({ transcript: never })._kmHasWords).toBe(true);
    expect(never).not.toHaveBeenCalled();
  });
});

it("maxWaitInSeconds can be read", () => {
  expect(setup().maxWaitInSeconds).toBe(10);
  expect(setup({ maxWaitInSeconds: 2 }).maxWaitInSeconds).toBe(2);
});
