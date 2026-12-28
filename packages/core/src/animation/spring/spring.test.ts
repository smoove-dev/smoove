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
