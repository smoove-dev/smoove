export { contrastRatio, parseColor, type RGBA, relativeLuminance } from "./animation/color.js";
export { Easing } from "./animation/easing.js";
export {
  type ExtrapolateType,
  type InterpolateOptions,
  interpolate,
} from "./animation/interpolate.js";
export { interpolateColors } from "./animation/interpolate-colors.js";
export { type Random, random } from "./animation/random.js";
export {
  defaultSpringConfig,
  measureSpring,
  type SpringConfig,
  type SpringOptions,
  spring,
} from "./animation/spring/index.js";
export { createCpuCanvas } from "./effects/apply.js";
export {
  type EffectFrameContext,
  type EffectPadding,
  type EffectPaddingBox,
  type EffectPass,
  type EffectRect,
  isSmooveEffect,
  maxPadding,
  normalizePadding,
  type SmooveEffect,
} from "./effects/contract.js";
// Content versioning: an effect that precomputes something from a node's pixels
// caches it against this, and it is what makes "did this node's content change"
// answerable from outside the pipeline.
export { contentVersion, peekContentVersion } from "./effects/dirty.js";
export {
  type AncestryMethods,
  findClip,
  findComposition,
  findSequence,
} from "./engine/ancestry.js";
export type { Caption, CaptionMap, WarmUpInfo } from "./engine/captions.js";
export { Clip, type ClipOptions, isClip } from "./engine/clip.js";
export {
  type AssetOptions,
  type BufferState,
  Composition,
  type CompositionEvent,
  type CompositionEventMap,
  type CompositionEventName,
  type CompositionOptions,
  type CompositionPlan,
  getComposition,
} from "./engine/composition.js";
export {
  detectEnvironment,
  type Environment,
  type EnvironmentMode,
  getEnvironment,
} from "./engine/environment.js";
export {
  type FrameAnchor,
  Marker,
  type MarkerKind,
  type MarkerOptions,
  MarkerPoint,
  type MarkerSource,
  type PlanStep,
  plan,
  // @internal — anchor resolution reused by @smoove/transitions.
  resolveFrameAnchor,
  type ScenePlacement,
} from "./engine/marker.js";
export {
  type ComputeOffsetsResult,
  // @internal — offset engine reused by @smoove/transitions.
  computeOffsets,
  type OffsetScene,
  type PlacedScene,
} from "./engine/offsets.js";
export {
  type FontFaceDescriptor,
  type FontLoader,
  getDefaultAudioSourceFactory,
  getDefaultFontLoader,
  getDefaultImageLoader,
  getDefaultVideoSourceFactory,
  type ImageCrossOrigin,
  type ImageLoader,
  type ImageLoadOptions,
  type LoadedImage,
  loadFontFace,
  loadMediaCodecs,
  type MediaCodecLoader,
  setDefaultAudioSourceFactory,
  setDefaultFontLoader,
  setDefaultImageLoader,
  setDefaultMediaCodecLoader,
  setDefaultVideoSourceFactory,
} from "./engine/runtime-defaults.js";
export {
  type FrameInfo,
  Sequence,
  type SequenceOptions,
  type SequenceProvider,
  type Updater,
} from "./engine/sequence.js";
export {
  Series,
  type SeriesOptions,
  type SeriesSceneOptions,
} from "./engine/series.js";
export { createSignal, type ReadonlySignal, type Signal } from "./engine/signal.js";
// Type-only on purpose: timeline.js participates in an import cycle with
// composition.js/sequence.js and must never be the first module of that
// cluster to evaluate — see the ordering note in timeline.ts.
export type { QuerySelector, TimelineOptions } from "./engine/timeline.js";
// The one WebGL bridge, shared by @smoove/transitions (Tier B presentations)
// and @smoove/effects (shader passes). Lives here so neither package has to
// depend on the other; @smoove/transitions re-exports all of it for back-compat.
export {
  GlCompositor,
  type GlPlatform,
  getCompositor,
  setCompositorFactory,
} from "./gl/compositor.js";
export {
  compileShader,
  createProgram,
  createTexture,
  type GlContext,
  VERTEX_SHADER,
  VERTEX_SHADER_100,
} from "./gl/shared.js";
export { transpileTo100 } from "./gl/transpile.js";
export type { GlUniforms } from "./gl/types.js";
export {
  type BackgroundValue,
  Block,
  type BlockConfig,
  type EdgeColor,
  type GradientBackground,
  type GradientStop,
  type Overflow,
  type ShadowProps,
} from "./layout/block.js";
export {
  isKMLayoutNode,
  isKMLayoutRoot,
  type KMLayoutNode,
  type LayoutBox,
  type LocalMeasuredLine,
  type MeasureContext,
} from "./layout/contract.js";
export {
  // @internal — flex sizing helpers reused by @smoove/media's Video node.
  applySize,
  type FlexilyNode,
  parseSize,
} from "./layout/flex/engine.js";
export { Flex } from "./layout/flex/flex.js";
export { FlexShape, type LeafConfig } from "./layout/flex/mixin.js";
export type {
  Align,
  AlignSelf,
  EdgeValue,
  FlexChildProps,
  FlexConfig,
  FlexDirection,
  FlexProps,
  FlexWrap,
  Justify,
  SizeValue,
} from "./layout/flex/types.js";
// smoove's plain container: a marker-stamped Konva.Group, so apps get the full
// drawing vocabulary from core without reaching into `Konva.*`. For automatic
// layout use `Flex`/`Block`; `Group` is the manual transform/grouping container.
export { Group, type GroupConfig, isGroupNode } from "./layout/group.js";
export {
  Image,
  type ImageConfig,
  type ObjectFit,
  type ObjectPosition,
} from "./layout/image.js";
export {
  type MeasuredLine,
  type MeasuredRect,
  type Measurement,
  type MeasureOptions,
  measure,
} from "./layout/measure.js";
export type { Origin, OriginApi, OriginProps } from "./layout/origin.js";
export {
  Arc,
  type ArcConfig,
  Arrow,
  type ArrowConfig,
  Circle,
  type CircleConfig,
  Ellipse,
  type EllipseConfig,
  Line,
  type LineConfig,
  Path,
  type PathConfig,
  Rect,
  type RectConfig,
  RegularPolygon,
  type RegularPolygonConfig,
  Ring,
  type RingConfig,
  Sprite,
  type SpriteConfig,
  Star,
  type StarConfig,
  TextPath,
  type TextPathConfig,
  Wedge,
  type WedgeConfig,
} from "./layout/shapes.js";
export {
  declaredHeight,
  declaredWidth,
  Sized,
  type SizedApi,
  type SizeInput,
} from "./layout/size.js";
export {
  Font,
  type FontConfig,
  type FontFace,
  type FontFaceRef,
  type FontStyleName,
} from "./layout/text/font.js";
// @internal: @smoove/renderer calls it when skia's own font list changes.
export { bumpFontVersion } from "./layout/text/font-version.js";
export { Text } from "./layout/text/text.js";
export type {
  FitConfig,
  HighlightConfig,
  TextAlign,
  TextConfig,
  TextDirection,
  TypewriterConfig,
} from "./layout/text/types.js";
export {
  AUDIO_MARK,
  CLIP_MARK,
  FONT_MARK,
  GROUP_MARK,
  isAudioNode,
  isClipNode,
  isTimelineNode,
  isVideoNode,
  MEDIA_MARK,
  TICK_MARK,
  TIMELINE_MARK,
  VIDEO_MARK,
} from "./markers.js";
export type { AudioAsset } from "./media/audio/asset.js";
export type { AudioSource, AudioSourceFactory } from "./media/audio/audio-source.js";
export { type AudioChannel, AudioMixer } from "./media/audio/mixer.js";
export { getMediaTime, type MediaTiming } from "./media/media-time.js";
export type { SeekMode, VideoSource, VideoSourceFactory } from "./media/video/video-source.js";
