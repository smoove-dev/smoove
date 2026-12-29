import type Konva from "konva";
import { RegularPolygon as KonvaRegularPolygon } from "konva/lib/shapes/RegularPolygon.js";
import { FlexShape } from "../flex/mixin.js";
import type { WithFlex } from "./config.js";

export type RegularPolygonConfig = WithFlex<Konva.RegularPolygonConfig>;
export class RegularPolygon extends FlexShape<Konva.RegularPolygon, RegularPolygonConfig>(
  KonvaRegularPolygon,
) {}
