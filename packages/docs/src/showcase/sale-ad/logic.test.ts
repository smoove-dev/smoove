import { describe, expect, it } from "vitest";
import {
  formatEndDate,
  formatPrice,
  offerFor,
  percentOff,
  readableOn,
  SHAPES,
  SHOPPERS,
  savingText,
} from "./logic";

describe("percentOff", () => {
  it("rounds the saving to a whole percentage", () => {
    expect(percentOff(80, 60)).toBe(25);
    expect(percentOff(100, 71)).toBe(29);
    expect(percentOff(89.9, 59.9)).toBe(33);
  });

  it.each([
    ["the new price is higher", 60, 80],
    ["the price is the same", 60, 60],
    ["both are zero", 0, 0],
    ["the saving rounds to nothing", 20, 19.99],
    ["the old price is missing", Number.NaN, 10],
    ["the new price is missing", 10, Number.NaN],
    ["the new price is below zero", 10, -5],
  ])("is null when %s", (_case, oldPrice, newPrice) => {
    expect(percentOff(oldPrice, newPrice)).toBeNull();
  });

  it("says 100 only when it is free", () => {
    expect(percentOff(1000, 1)).toBe(99);
    expect(percentOff(1000, 0)).toBe(100);
  });
});

describe("readableOn", () => {
  it("picks the text color that stands out", () => {
    expect(readableOn("#ffe100")).toBe("#111111");
    expect(readableOn("#1b1464")).toBe("#ffffff");
    expect(readableOn("#ffffff")).toBe("#111111");
    expect(readableOn("#000000")).toBe("#ffffff");
  });
});

describe("formatPrice", () => {
  it("shows cents only when there are some", () => {
    expect(formatPrice(60, "USD")).toBe("$60");
    expect(formatPrice(59.9, "USD")).toBe("$59.90");
    expect(formatPrice(1200, "EUR")).toBe("€1,200");
    expect(formatPrice(60, "ILS")).toBe("₪60");
  });

  it("is empty for a missing price", () => {
    expect(formatPrice(Number.NaN, "USD")).toBe("");
  });
});

describe("formatEndDate", () => {
  it("names the same day in any time zone", () => {
    expect(formatEndDate("2026-11-30")).toBe("November 30");
    expect(formatEndDate("2026-01-01")).toBe("January 1");
  });

  it("is empty for a missing date", () => {
    expect(formatEndDate("")).toBe("");
    expect(formatEndDate("soon")).toBe("");
  });
});

describe("SHAPES", () => {
  it("has the size of each shape", () => {
    expect(SHAPES).toEqual({
      square: { width: 1080, height: 1080 },
      story: { width: 1080, height: 1920 },
      wide: { width: 1920, height: 1080 },
    });
  });
});

describe("offerFor", () => {
  const lamp = { oldPrice: 129, newPrice: 89 };

  it("gives a new shopper the price of the product", () => {
    expect(offerFor(lamp, SHOPPERS[0])).toEqual({ newPrice: 89, note: "" });
  });

  it("takes a share off for others, in whole units, and says so", () => {
    expect(offerFor(lamp, { id: "x", label: "X", note: "Member price", extra: 0.1 })).toEqual({
      newPrice: 80,
      note: "Member price",
    });
  });
});

describe("savingText", () => {
  it("says it in percent or in money", () => {
    const ad = { oldPrice: 129, newPrice: 89, currency: "USD" } as const;
    expect(savingText({ ...ad, saving: "percent" })).toBe("31% off");
    expect(savingText({ ...ad, saving: "amount" })).toBe("Save $40");
  });

  it("is empty when nothing is saved", () => {
    expect(savingText({ oldPrice: 50, newPrice: 50, currency: "USD", saving: "amount" })).toBe("");
  });
});
