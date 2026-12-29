import type Konva from "konva";
import { Wedge as KonvaWedge } from "konva/lib/shapes/Wedge.js";
import { FlexShape } from "../flex/mixin.js";
import type { WithFlex } from "./config.js";

export type WedgeConfig = WithFlex<Konva.WedgeConfig>;
export class Wedge extends FlexShape<Konva.Wedge, WedgeConfig>(KonvaWedge) {}
