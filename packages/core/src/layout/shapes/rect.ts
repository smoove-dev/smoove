import type Konva from "konva";
import { Rect as KonvaRect } from "konva/lib/shapes/Rect.js";
import { FlexShape } from "../flex/mixin.js";
import type { WithFlex } from "./config.js";

export type RectConfig = WithFlex<Konva.RectConfig>;
export class Rect extends FlexShape<Konva.Rect, RectConfig>(KonvaRect) {}
