import type Konva from "konva";
import { Star as KonvaStar } from "konva/lib/shapes/Star.js";
import { FlexShape } from "../flex/mixin.js";
import type { WithFlex } from "./config.js";

export type StarConfig = WithFlex<Konva.StarConfig>;
export class Star extends FlexShape<Konva.Star, StarConfig>(KonvaStar) {}
