// The WebGL bridge moved to @smoove/core so @smoove/effects can run shader
// passes without depending on this package. Re-exported here unchanged, so
// existing imports from @smoove/transitions keep working.
// The spring moved to @smoove/core too, next to `interpolate`.
export {
  defaultSpringConfig,
  GlCompositor,
  type GlContext,
  type GlPlatform,
  type GlUniforms,
  getCompositor,
  measureSpring,
  type SpringConfig,
  setCompositorFactory,
  spring,
  transpileTo100,
  VERTEX_SHADER,
  VERTEX_SHADER_100,
} from "@smoove/core";
export { glTransition } from "./gl/gl-transition.js";
export * from "./presentations/index.js";
export {
  type LinearTimingOptions,
  linearTiming,
  type SpringTimingOptions,
  springTiming,
} from "./timings/index.js";
export {
  TransitionSeries,
  type TransitionSeriesOptions,
  type TransitionSeriesSceneOptions,
  type TransitionSeriesTransitionOptions,
} from "./transition-series.js";
export type { Presentation, PresentationDims, Timing } from "./types.js";
