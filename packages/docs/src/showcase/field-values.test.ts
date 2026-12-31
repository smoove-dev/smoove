import { describe, expect, it } from "vitest";
import { parseNumber, someUnseen, textOf } from "./field-values";

describe("parseNumber", () => {
  it("reads a number that is large enough", () => {
    expect(parseNumber("59.9", 0)).toBe(59.9);
    expect(parseNumber("0", 0)).toBe(0);
  });

  it.each(["", "  ", "abc", "-1", "1e999"])("is null for %j", (text) => {
    expect(parseNumber(text, 0)).toBeNull();
  });
});

describe("someUnseen", () => {
  it("finds a failed value that has no field on the page", () => {
    expect(someUnseen(["photos"], ["title", "year"])).toBe(true);
    expect(someUnseen(["cover", "template"], ["cover"])).toBe(true);
  });

  it("leaves it to the fields when they all show", () => {
    expect(someUnseen(["cover"], ["cover", "title"])).toBe(false);
    expect(someUnseen([], ["cover"])).toBe(false);
  });
});

describe("textOf", () => {
  it("keeps what was typed, also when it isn't a number yet", () => {
    expect(textOf({ text: "", value: 89 }, 89)).toBe("");
    expect(textOf({ text: "89.", value: 89 }, 89)).toBe("89.");
  });

  it("follows the value when it changes somewhere else", () => {
    expect(textOf({ text: "", value: 89 }, 70)).toBe("70");
    expect(textOf(null, 70)).toBe("70");
  });
});
