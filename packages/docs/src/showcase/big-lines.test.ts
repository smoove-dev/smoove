import { describe, expect, it } from "vitest";
import { bigLines } from "./big-lines";

describe("bigLines", () => {
  // Every letter is as wide as half the font size.
  const widthOf = (text: string) => text.length * 0.5;

  it("keeps a short name on one line when that is the largest", () => {
    expect(bigLines("Lamp", widthOf, { width: 400, height: 200 })).toEqual({
      lines: ["Lamp"],
      size: 200,
    });
  });

  it("breaks between words when that makes them larger", () => {
    const { lines, size } = bigLines("Arc desk lamp", widthOf, { width: 400, height: 600 });
    expect(lines).toEqual(["Arc", "desk", "lamp"]);
    expect(size).toBe(200);
  });

  it("keeps the order and every word of a long name", () => {
    const name = "Adjustable reading lamp with a weighted steel base";
    const { lines, size } = bigLines(name, widthOf, { width: 900, height: 500 });
    expect(lines.join(" ")).toBe(name);
    expect(lines.length).toBeLessThanOrEqual(4);
    expect(Math.max(...lines.map(widthOf)) * size).toBeLessThanOrEqual(900.01);
  });

  it("is empty for an empty name", () => {
    expect(bigLines("  ", widthOf, { width: 400, height: 200 })).toEqual({ lines: [], size: 0 });
  });

  it("measures a long name only a few times, because it runs on every frame", () => {
    let measured = 0;
    const counted = (text: string) => {
      measured++;
      return widthOf(text);
    };
    const name = "a b c d e f g h i j k l m n o p q r s t u v w x y z a b c d";
    const { lines } = bigLines(name, counted, { width: 900, height: 500 });
    expect(lines.join(" ")).toBe(name);
    expect(measured).toBeLessThan(50);
  });

  it("finds the best breaks when each line also has padding", () => {
    const padded = (text: string) => widthOf(text) + 2;
    const { lines, size } = bigLines("one two three four", padded, { width: 600, height: 180 });
    expect(lines).toEqual(["one two", "three four"]);
    expect(size).toBeCloseTo(600 / 7);
  });
});
