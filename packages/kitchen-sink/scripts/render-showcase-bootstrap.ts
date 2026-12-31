// Runs inside Vite's module graph, so the renderer and the showcase
// compositions share one @smoove/core.
import { setupServerRendering } from "@smoove/renderer";

setupServerRendering();

export { renderComposition, renderStill } from "@smoove/renderer";
