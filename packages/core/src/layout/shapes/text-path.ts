import type Konva from "konva";
import { TextPath as KonvaTextPath } from "konva/lib/shapes/TextPath.js";
import { FlexShape } from "../flex/mixin.js";
import { canvasFont } from "../text/font-family.js";
import type { WithFlex } from "./config.js";

export type TextPathConfig = WithFlex<Konva.TextPathConfig>;
export class TextPath extends FlexShape<Konva.TextPath, TextPathConfig>(KonvaTextPath) {
  override _getContextFont(): string {
    return canvasFont(this);
  }
}
