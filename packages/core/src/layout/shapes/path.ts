import type Konva from "konva";
import { Path as KonvaPath } from "konva/lib/shapes/Path.js";
import { FlexShape } from "../flex/mixin.js";
import type { WithFlex } from "./config.js";

export type PathConfig = WithFlex<Konva.PathConfig>;
export class Path extends FlexShape<Konva.Path, PathConfig>(KonvaPath) {}
