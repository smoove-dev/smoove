import { describe, expect, it } from "vitest";
import { captionAt, transcriptLines } from "./captions.js";

const captions = [
  { from: 0, to: 60, text: "one\ntwo" },
  { from: 60, to: 120, text: "three" },
];

it.each([
  [0, "one\ntwo"],
  [59, "one\ntwo"],
  [60, "three"],
  [119, "three"],
  [120, ""],
])("the caption at frame %i", (frame, text) => {
  expect(captionAt(captions, frame)).toBe(text);
});

describe("the lines of a transcript", () => {
  it("are its paragraphs", () => {
    expect(transcriptLines("One.\n\n  Two.  ", [])).toEqual(["One.", "Two."]);
  });
  it("are the captions when there is no transcript", () => {
    expect(transcriptLines(null, captions)).toEqual(["one two", "three"]);
  });
  it("are none when the author says there is nothing to read", () => {
    expect(transcriptLines("", captions)).toEqual([]);
  });
});
