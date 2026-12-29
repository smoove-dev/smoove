import type Konva from "konva";
import { Ring as KonvaRing } from "konva/lib/shapes/Ring.js";
import { FlexShape } from "../flex/mixin.js";
import type { WithFlex } from "./config.js";

export type RingConfig = WithFlex<Konva.RingConfig>;
export class Ring extends FlexShape<Konva.Ring, RingConfig>(KonvaRing) {}
