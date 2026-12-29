import type Konva from "konva";
import { Line as KonvaLine } from "konva/lib/shapes/Line.js";
import { FlexShape } from "../flex/mixin.js";
import type { WithFlex } from "./config.js";

export type LineConfig = WithFlex<Konva.LineConfig>;
export class Line extends FlexShape<Konva.Line, LineConfig>(KonvaLine) {}
