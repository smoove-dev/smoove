import { describe, expect, it } from "vitest";
import { measureSpring, type SpringOptions, spring } from "./index.js";

const fps = 30;
const curve = (opts: Partial<SpringOptions>, frames = 90) =>
  Array.from({ length: frames }, (_, frame) => spring({ frame, fps, ...opts }));

describe("spring", () => {
  it("goes from 0 to 1, past it, and settles", () => {
    const values = curve({});
    expect(values[0]).toBe(0);
    expect(Math.max(...values)).toBeGreaterThan(1.1);
    expect(values.at(-1)).toBeCloseTo(1, 2);
  });

  it("maps onto from and to", () => {
    expect(spring({ frame: 0, fps, from: 20, to: 50 })).toBe(20);
    expect(spring({ frame: 300, fps, from: 20, to: 50 })).toBeCloseTo(50, 5);
  });

  it("names itself in errors", () => {
    expect(() => spring({ frame: 1, fps, config: { mass: 0 } })).toThrow(/^spring: config\.mass/);
    expect(() => measureSpring({ fps, threshold: -1 })).toThrow(/^measureSpring: threshold must/);
  });
});

describe("spring delay", () => {
  const variants: [string, Partial<SpringOptions>][] = [
    ["plain", {}],
    ["from and to", { from: 40, to: -10 }],
    ["durationInFrames", { durationInFrames: 20 }],
    ["reverse", { reverse: true }],
    ["reverse with durationInFrames", { reverse: true, durationInFrames: 25 }],
  ];

  it.each(variants)("holds the first value, then plays the same curve: %s", (_name, opts) => {
    const plain = curve(opts, 60);
    const delayed = curve({ ...opts, delay: 12 }, 72);
    expect(delayed.slice(0, 12)).toEqual(Array(12).fill(plain[0]));
    expect(delayed.slice(12)).toEqual(plain);
  });

  it("leaves durationInFrames as the length of the movement itself", () => {
    const opts = { fps, durationInFrames: 20, delay: 10 };
    expect(Math.abs(spring({ ...opts, frame: 30 }) - 1)).toBeLessThan(0.005);
  });

  it("settles at the delay plus the measured length", () => {
    const settled = 15 + measureSpring({ fps });
    const values = curve({ delay: 15 }, settled + 60);
    expect(values.slice(settled).every((v) => Math.abs(v - 1) < 0.005)).toBe(true);
    expect(Math.abs((values[settled - 1] as number) - 1)).toBeGreaterThanOrEqual(0.005);
  });

  it("starts part of the way in when negative", () => {
    expect(spring({ frame: 0, fps, delay: -5 })).toBe(spring({ frame: 5, fps }));
  });

  it("takes a fractional delay", () => {
    expect(spring({ frame: 10, fps, delay: 2.5 })).toBe(spring({ frame: 7.5, fps }));
  });
});

describe("spring overshootClamping", () => {
  const config = { overshootClamping: true };

  it.each([
    [0, 1],
    [20, 50],
    [50, 20],
  ])("stops at the target and stays there, from %d to %d", (from, to) => {
    const free = curve({ from, to });
    const clamped = curve({ from, to, config });
    const arrival = free.findIndex((v) => (to > from ? v >= to : v <= to));
    expect(arrival).toBeGreaterThan(0);
    expect(clamped.slice(0, arrival)).toEqual(free.slice(0, arrival));
    expect(clamped.slice(arrival)).toEqual(Array(90 - arrival).fill(to));
  });

  it.each<Partial<SpringOptions>>([
    {},
    { durationInFrames: 40 },
    { from: 50, to: 20 },
  ])("never passes either end in reverse: %j", (opts) => {
    const { from = 0, to = 1 } = opts;
    const values = curve({ ...opts, config, reverse: true });
    expect(Math.max(...values)).toBeLessThanOrEqual(Math.max(from, to));
    expect(Math.min(...values)).toBeGreaterThanOrEqual(Math.min(from, to));
    expect(values.at(-1)).toBe(from);
  });

  it("settles when it arrives", () => {
    const settled = measureSpring({ fps, config });
    expect(settled).toBeLessThan(measureSpring({ fps }));
    expect(Math.abs(spring({ frame: settled, fps, config }) - 1)).toBeLessThan(0.005);
  });

  it("changes nothing on a spring that doesn't bounce", () => {
    const stiff = { damping: 30 };
    expect(curve({ config: { ...stiff, ...config } })).toEqual(curve({ config: stiff }));
  });
});

describe("spring at the limits", () => {
  it("is at rest after an endless wait, and holds before one", () => {
    expect(spring({ frame: 0, fps, delay: Number.NEGATIVE_INFINITY })).toBe(1);
    expect(spring({ frame: 0, fps, delay: -1e15 })).toBe(1);
    expect(spring({ frame: Number.POSITIVE_INFINITY, fps, from: 3, to: 7 })).toBe(7);
    expect(spring({ frame: Number.POSITIVE_INFINITY, fps, reverse: true })).toBe(0);
    expect(spring({ frame: 9, fps, delay: Number.POSITIVE_INFINITY })).toBe(0);
    expect(spring({ frame: Number.NEGATIVE_INFINITY, fps })).toBe(0);
  });

  it("jumps when durationInFrames is 0", () => {
    const opts = { from: 2, to: 5, durationInFrames: 0, delay: 3 };
    expect(curve(opts, 5)).toEqual([2, 2, 2, 5, 5]);
    expect(curve({ ...opts, reverse: true }, 5)).toEqual([5, 5, 5, 2, 2]);
  });

  it.each<[Partial<SpringOptions>, RegExp]>([
    [{ frame: Number.NaN }, /^spring: frame and delay/],
    [{ delay: Number.NaN }, /^spring: frame and delay/],
    [{ durationInFrames: -1 }, /^spring: durationInFrames/],
    [{ durationInFrames: Number.POSITIVE_INFINITY }, /^spring: durationInFrames/],
    [{ durationRestThreshold: 0, reverse: true }, /^spring: durationRestThreshold/],
    [{ durationRestThreshold: 0, durationInFrames: 9 }, /^spring: durationRestThreshold/],
  ])("throws on %j", (opts, message) => {
    expect(() => spring({ frame: 5, fps, ...opts })).toThrow(message);
  });

  it.each(["frame", "delay", "durationInFrames"])("cuts a long bad %s short", (key) => {
    const bad = { frame: 5, fps, [key]: "x".repeat(10_000) } as SpringOptions;
    expect(() => spring(bad)).toThrow(/^spring: .{1,200}$/);
  });
});
