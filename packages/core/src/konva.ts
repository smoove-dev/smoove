import type KonvaFull from "konva";
import KonvaCore from "konva/lib/Core.js";
import { Blur } from "konva/lib/filters/Blur.js";
import { Brighten } from "konva/lib/filters/Brighten.js";
import { Brightness } from "konva/lib/filters/Brightness.js";
import { Contrast } from "konva/lib/filters/Contrast.js";
import { Grayscale } from "konva/lib/filters/Grayscale.js";
import { Invert } from "konva/lib/filters/Invert.js";
import { Sepia } from "konva/lib/filters/Sepia.js";

/**
 * Konva without its shapes and most of its filters, for smoove's own use.
 *
 * `import Konva from "konva"` puts every shape and filter in the browser bundle
 * of every app. This is the same object that import returns, so classes,
 * settings and `instanceof` are shared with an app that imports all of Konva;
 * only what has been loaded onto it differs. A shape class comes from its own
 * module, `konva/lib/shapes/Rect.js`.
 *
 * Only types may come from `"konva"`: one value import anywhere in smoove
 * brings all of it back. `scripts/smoke-browser.mjs` checks the bundle.
 */
const Konva: typeof KonvaCore = KonvaCore;

// Where the canvas has no `filter` (Safari), Konva runs a CSS filter string such
// as `"blur(4px)"` through these, and older versions look them up here. An app
// can write one without importing Konva, so they are always there. Before 10.6
// Brightness calls a setter that only Brighten's module adds.
const loaded = Konva as { Filters?: object };
loaded.Filters ??= { Blur, Brighten, Brightness, Contrast, Grayscale, Invert, Sepia };

// Types only, so `Konva.Node` reads as it does with the full import.
namespace Konva {
  export type Container = KonvaFull.Container;
  export type Context = KonvaFull.Context;
  export type Group = KonvaFull.Group;
  export type GroupConfig = KonvaFull.GroupConfig;
  export type Image = KonvaFull.Image;
  export type Layer = KonvaFull.Layer;
  export type LayerConfig = KonvaFull.LayerConfig;
  export type Node = KonvaFull.Node;
  export type Rect = KonvaFull.Rect;
  export type Shape = KonvaFull.Shape;
  export type ShapeConfig = KonvaFull.ShapeConfig;
  export type Stage = KonvaFull.Stage;
  export type StageConfig = KonvaFull.StageConfig;
  export type Text = KonvaFull.Text;
  export type Transform = KonvaFull.Transform;
}

export default Konva;

type Registry = { Text?: typeof KonvaFull.Text; Image?: typeof KonvaFull.Image };

/**
 * Whether `node` is a `Konva.Text`. Konva adds a class to its global object when
 * the class's module loads, so looking there keeps text out of the bundle of an
 * app that has none: with no class loaded there is no such node either.
 */
export function isKonvaText(node: KonvaFull.Node): node is KonvaFull.Text {
  const { Text } = Konva as Registry;
  return Text !== undefined && node instanceof Text;
}

/** Whether `node` is a `Konva.Image`. See {@link isKonvaText}. */
export function isKonvaImage(node: KonvaFull.Node): node is KonvaFull.Image {
  const { Image } = Konva as Registry;
  return Image !== undefined && node instanceof Image;
}
