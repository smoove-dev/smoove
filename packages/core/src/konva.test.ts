import FullKonva from "konva";
import { describe, expect, it } from "vitest";
import {
  Arc,
  Arrow,
  Circle,
  Ellipse,
  Line,
  Path,
  Rect,
  RegularPolygon,
  Ring,
  Sprite,
  Star,
  TextPath,
  Wedge,
} from "./index.js";
import Konva, { isKonvaImage, isKonvaText } from "./konva.js";

describe("the narrow Konva import", () => {
  it("is the object an app gets from `konva`", () => {
    expect(Konva).toBe(FullKonva);
  });

  it("keeps every filter of an app that imports all of Konva", () => {
    expect(FullKonva.Filters.Pixelate).toBeTypeOf("function");
    expect(FullKonva.Filters.Blur).toBeTypeOf("function");
  });

  it("builds every shape on Konva's own class", () => {
    const shapes = {
      Arc,
      Arrow,
      Circle,
      Ellipse,
      Line,
      Path,
      Rect,
      RegularPolygon,
      Ring,
      Sprite,
      Star,
      TextPath,
      Wedge,
    };
    for (const [name, Shape] of Object.entries(shapes)) {
      const KonvaShape = FullKonva[name as keyof typeof shapes];
      expect(Object.create(Shape.prototype), name).toBeInstanceOf(KonvaShape);
    }
  });

  it("recognizes raw text and images", () => {
    const text = new FullKonva.Text({ text: "a" });
    const image = new FullKonva.Image({ image: undefined });
    const rect = new FullKonva.Rect();
    expect([text, image, rect].map(isKonvaText)).toEqual([true, false, false]);
    expect([text, image, rect].map(isKonvaImage)).toEqual([false, true, false]);
  });
});
