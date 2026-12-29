import type Konva from "konva";
import { Circle as KonvaCircle } from "konva/lib/shapes/Circle.js";
import { FlexShape } from "../flex/mixin.js";
import type { WithFlex } from "./config.js";

export type CircleConfig = WithFlex<Konva.CircleConfig>;
export class Circle extends FlexShape<Konva.Circle, CircleConfig>(KonvaCircle) {}
