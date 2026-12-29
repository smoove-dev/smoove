import type Konva from "konva";
import { Sprite as KonvaSprite } from "konva/lib/shapes/Sprite.js";
import { FlexShape } from "../flex/mixin.js";
import type { WithFlex } from "./config.js";

export type SpriteConfig = WithFlex<Konva.SpriteConfig>;
export class Sprite extends FlexShape<Konva.Sprite, SpriteConfig>(KonvaSprite) {}
