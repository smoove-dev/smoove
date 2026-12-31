import { describe, expect, it } from "vitest";
import {
  clockAt,
  formatTime,
  ordinal,
  paceOf,
  placeOf,
  ripple,
  routePoints,
  splitsOf,
} from "./logic";

describe("formatTime", () => {
  it("is written like on a race clock", () => {
    expect(formatTime(13328)).toBe("3:42:08");
    expect(formatTime(2465)).toBe("41:05");
    expect(formatTime(2464.6)).toBe("41:05");
  });
});

describe("paceOf", () => {
  it("is minutes for one kilometer", () => {
    expect(paceOf(3000, 10)).toBe("5:00");
    expect(paceOf(13328, 42.195)).toBe("5:16");
  });
});

describe("splitsOf", () => {
  const splits = splitsOf({ name: "Maya", km: 42.195, seconds: 13328 });

  it("adds up to the finish time", () => {
    expect(splits.at(-1)?.km).toBe(42.195);
    expect(splits.at(-1)?.total).toBeCloseTo(13328, 6);
    expect(splits.reduce((sum, { seconds }) => sum + seconds, 0)).toBeCloseTo(13328, 6);
  });

  it("has at most nine parts, in whole kilometers", () => {
    expect(splits.length).toBeLessThanOrEqual(9);
    expect(splits.slice(0, -1).every(({ km }) => Number.isInteger(km))).toBe(true);
  });

  it("is the same every time, and another for someone else", () => {
    expect(splitsOf({ name: "Maya", km: 42.195, seconds: 13328 })).toEqual(splits);
    expect(splitsOf({ name: "Tom", km: 42.195, seconds: 13328 })).not.toEqual(splits);
  });
});

describe("clockAt", () => {
  it("runs from zero to the finish time", () => {
    const splits = splitsOf({ name: "Maya", km: 10, seconds: 2465 });
    expect(clockAt(splits, 0)).toBe(0);
    expect(clockAt(splits, 1)).toBeCloseTo(2465, 6);
    expect(clockAt(splits, 0.5)).toBeGreaterThan(clockAt(splits, 0.4));
  });
});

describe("placeOf", () => {
  it("gets worse with a slower time, and stays in the race", () => {
    const race = { km: 10, runners: 500 };
    expect(placeOf({ ...race, seconds: 1800 })).toBeLessThan(placeOf({ ...race, seconds: 3000 }));
    expect(placeOf({ ...race, seconds: 1 })).toBe(1);
    expect(placeOf({ ...race, seconds: 99999 })).toBe(500);
  });
});

describe("ordinal", () => {
  it.each([
    [1, "1st"],
    [2, "2nd"],
    [3, "3rd"],
    [11, "11th"],
    [112, "112th"],
    [1203, "1,203rd"],
  ])("writes %i", (n, text) => expect(ordinal(n)).toBe(text));
});

describe("routePoints", () => {
  it.each(["river", "loop", "coast"] as const)("walks the %s route in even steps", (id) => {
    const points = routePoints(id);
    const steps = points
      .slice(1)
      .map((p, i) => Math.hypot(p.x - (points[i]?.x ?? 0), p.y - (points[i]?.y ?? 0)));
    expect(Math.max(...steps) / Math.min(...steps)).toBeLessThan(1.3);
    expect(points.every(({ x, y }) => x >= 0 && x <= 1 && y >= 0 && y <= 1)).toBe(true);
  });
});

describe("ripple", () => {
  it("goes from 0 to almost 1, again and again", () => {
    expect(ripple(100, 100, 9)).toBe(0);
    expect(ripple(103, 100, 9)).toBeCloseTo(1 / 3);
    expect(ripple(109, 100, 9)).toBe(0);
  });

  it("is never below 0, also before the start", () => {
    for (let at = 0; at < 60; at++) expect(ripple(at, 30, 9)).toBeGreaterThanOrEqual(0);
  });
});
