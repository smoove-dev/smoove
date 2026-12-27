import { describe, expect, it } from "vitest";
import { encodePng } from "./capture.js";

function canvasThrowing(name: string, message: string): HTMLCanvasElement {
  return {
    toDataURL: () => {
      const err = new Error(message);
      err.name = name;
      throw err;
    },
  } as unknown as HTMLCanvasElement;
}

describe("encodePng", () => {
  it("explains a tainted canvas instead of passing on the browser's error", () => {
    const canvas = canvasThrowing("SecurityError", "Tainted canvases may not be exported.");
    expect(() => encodePng(canvas)).toThrow(/crossOrigin: null/);
  });

  it("lets any other error through", () => {
    expect(() => encodePng(canvasThrowing("Error", "out of memory"))).toThrow("out of memory");
  });
});
