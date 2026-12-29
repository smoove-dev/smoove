import type Konva from "konva";
import { Arc as KonvaArc } from "konva/lib/shapes/Arc.js";
import { FlexShape } from "../flex/mixin.js";
import type { WithFlex } from "./config.js";

export type ArcConfig = WithFlex<Konva.ArcConfig>;
export class Arc extends FlexShape<Konva.Arc, ArcConfig>(KonvaArc) {}
