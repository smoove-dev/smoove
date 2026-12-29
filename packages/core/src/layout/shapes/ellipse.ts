import type Konva from "konva";
import { Ellipse as KonvaEllipse } from "konva/lib/shapes/Ellipse.js";
import { FlexShape } from "../flex/mixin.js";
import type { WithFlex } from "./config.js";

export type EllipseConfig = WithFlex<Konva.EllipseConfig>;
export class Ellipse extends FlexShape<Konva.Ellipse, EllipseConfig>(KonvaEllipse) {}
