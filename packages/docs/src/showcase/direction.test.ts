import { describe, expect, it } from "vitest";
import { textDirection } from "./direction";

describe("textDirection", () => {
  it("follows the first letter that has a direction", () => {
    expect(textDirection("Desk lamp")).toBe("ltr");
    expect(textDirection("מנורת שולחן")).toBe("rtl");
    expect(textDirection("مصباح")).toBe("rtl");
    expect(textDirection("50% מנורה")).toBe("rtl");
    expect(textDirection("Lamp מנורה")).toBe("ltr");
  });

  it("is left to right when nothing decides", () => {
    expect(textDirection("")).toBe("ltr");
    expect(textDirection("123 !")).toBe("ltr");
  });
});
