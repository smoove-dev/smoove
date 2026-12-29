import type Konva from "konva";
import { Arrow as KonvaArrow } from "konva/lib/shapes/Arrow.js";
import { FlexShape } from "../flex/mixin.js";
import type { WithFlex } from "./config.js";

export type ArrowConfig = WithFlex<Konva.ArrowConfig>;
export class Arrow extends FlexShape<Konva.Arrow, ArrowConfig>(KonvaArrow) {}
