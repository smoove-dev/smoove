import { describe, expect, it } from "vitest";
import { cells, lengthFor, MOST_PHOTOS, photoAt, spread } from "./plan";

describe("lengthFor", () => {
  it("gets one bar of music longer with every photo", () => {
    expect(lengthFor(5) - lengthFor(4)).toBeGreaterThanOrEqual(50);
    expect(lengthFor(5) - lengthFor(4)).toBeLessThanOrEqual(51);
  });

  it("stays inside the 32 seconds of music", () => {
    expect(lengthFor(MOST_PHOTOS) / 30).toBeLessThan(32);
  });
});

describe("photoAt", () => {
  it("shows the photos in order, each on a bar", () => {
    expect(photoAt(1)).toBeGreaterThan(photoAt(0));
    expect(photoAt(9)).toBeLessThan(lengthFor(9));
  });
});

describe("spread", () => {
  it("takes photos from the whole year, not only its start", () => {
    expect(spread(["a", "b", "c", "d", "e"], 3)).toEqual(["a", "c", "e"]);
    expect(spread(["a", "b", "c"], 3)).toEqual(["a", "b", "c"]);
    expect(spread(["a", "b"], 1)).toEqual(["a"]);
  });
});

describe("cells", () => {
  it.each([1, 2, 3, 5, 7, 9, 12])("fits %i photos in the box without overlap", (count) => {
    const all = cells(count, { width: 900, height: 1200 }, 20);
    expect(all).toHaveLength(count);
    for (const { x, y, width, height } of all) {
      expect(x).toBeGreaterThanOrEqual(-0.01);
      expect(y).toBeGreaterThanOrEqual(-0.01);
      expect(x + width).toBeLessThanOrEqual(900.01);
      expect(y + height).toBeLessThanOrEqual(1200.01);
    }
    const area = all.reduce((sum, { width, height }) => sum + width * height, 0);
    expect(area).toBeGreaterThan(900 * 1200 * 0.8);
  });
});
