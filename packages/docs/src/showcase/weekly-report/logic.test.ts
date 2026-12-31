import { describe, expect, it } from "vitest";
import { bestDay, change, dotValue, total } from "./logic";

describe("total", () => {
  it("adds up the week", () => expect(total([1, 2, 3, 4, 5, 6, 7])).toBe(28));
});

describe("bestDay", () => {
  it("is the first of the highest days", () => {
    expect(bestDay([3, 9, 9, 1, 0, 0, 0])).toBe(1);
  });
});

describe("change", () => {
  it("compares with the week before", () => {
    expect(change(112, 100)).toBe("12% more than last week");
    expect(change(80, 100)).toBe("20% less than last week");
    expect(change(100, 100)).toBe("The same as last week");
  });

  it("says nothing when there was no week before", () => {
    expect(change(10, 0)).toBe("");
  });
});

describe("dotValue", () => {
  it("is a round number that keeps the highest column inside the frame", () => {
    expect(dotValue(12, 14)).toBe(1);
    expect(dotValue(140, 14)).toBe(10);
    expect(dotValue(141, 14)).toBe(15);
    expect(dotValue(0, 14)).toBe(1);
  });
});
