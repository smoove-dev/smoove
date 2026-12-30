/**
 * Standalone (`<script>` tag) entry. Bundles everything and exposes the
 * authoring vocabulary on the global object so a page with no bundler can
 * build a Composition and hand it to `<smoove-player>`:
 *
 * ```html
 * <link rel="stylesheet" href="player.css" />
 * <script src="player.global.js"></script>
 * <smoove-player controls></smoove-player>
 * <script>
 *   const { Composition, Sequence, Rect } = window.Smoove;
 *   const comp = new Composition({ width: 640, height: 360, fps: 30, durationInFrames: 90 });
 *   // ...build comp...
 *   document.querySelector("smoove-player").composition = comp;
 * </script>
 * ```
 */

// biome-ignore assist/source/organizeImports: must stay first, to run before Konva loads
import { pageKonva } from "./page-konva.js";

import * as Smoove from "@smoove/core";
import Konva from "konva";

// Registers <smoove-player> + every control element as a side effect.
import "./index.js";

declare global {
  interface Window {
    Smoove: typeof Smoove;
    /** The player's Konva, whatever `window.Konva` is. */
    SmooveKonva: typeof Konva;
    /** The page's own Konva if it had one, otherwise the player's. */
    Konva: typeof Konva;
  }
}

const g = globalThis as unknown as Window;
g.Smoove = Smoove;
g.SmooveKonva = Konva;
g.Konva = (pageKonva as typeof Konva | undefined) ?? Konva;

// Re-exported so the IIFE global (`window.SmoovePlayer`) carries the
// player element classes too.
export * from "./index.js";
