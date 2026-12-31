import { describe, expect, it } from "vitest";
import { joinLines } from "./lines";

describe("joinLines", () => {
  it("gives every word its own line while there is room", () => {
    expect(joinLines("Happy  Days ", 3)).toEqual(["Happy", "Days"]);
  });

  it("puts the shortest neighbors together, and loses no word", () => {
    expect(joinLines("Everything Is Going To Be Okay", 3)).toEqual([
      "Everything",
      "Is Going",
      "To Be Okay",
    ]);
  });

  it("gives nothing for an empty title", () => {
    expect(joinLines("  ", 3)).toEqual([]);
  });
});
