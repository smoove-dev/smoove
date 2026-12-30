import {
  Circle,
  Composition,
  Easing,
  Group,
  interpolate,
  Line,
  plan,
  Rect,
  Sequence,
  Text,
} from "@smoove/core";
import Comfortaa from "@smoove/google-fonts/comfortaa";

const fps = 60;
const width = 1280;
const height = 720;

// Every color in the video, decided once. The checks file declares the same
// palette, so `npx smoove agent check` warns about any color outside it.
export const palette = {
  bg: "#0d1117",
  fg: "#e6edf3",
  muted: "#8b949e",
  accent: "#FFC23C",
  coral: "#FF5640",
  teal: "#15CDA8",
};

// The beats, back to back. Registering them on the composition names them for
// tools: `npx smoove agent sheet` shows one tile per beat, and
// `npx smoove agent snap --at lockup` jumps to one.
export const beats = plan({
  mark: { durationInFrames: 34 }, // the dot pops in and blinks
  sweep: { durationInFrames: 48 }, // it glides left, then sweeps the bars in
  lockup: { durationInFrames: 38 }, // the logo makes room for the wordmark
  slogan: { durationInFrames: 120 }, // the slogan types itself, then holds
});

const comp = new Composition({
  id: "hello-smoove",
  fps,
  durationInFrames: beats.slogan.end,
  plan: beats,
  width,
  height,
  loop: true,
  // Editable in the studio (see the registry's propsSchema); the plain player
  // just uses this default.
  props: { slogan: "What you code is what you play." },
  // What the video says and shows, for screen readers. Update it with the copy.
  transcript: ({ props }) => `smoove. ${props.slogan}`,
});
const p = () => comp.props.get();

// The wordmark font. Registered on the sequence below so the composition
// buffers until the faces are loaded.
export const comfortaa = new Comfortaa({ weights: ["400", "700"] });

// No `from`/`durationInFrames` given: the sequence spans the whole composition.
const main = new Sequence();
// Full-size background. Keep one — exports and renders composite onto it;
// without it the output background differs from the page behind the player.
main.add(new Rect({ x: 0, y: 0, width, height, fill: palette.bg }));
main.add(comfortaa);

// ---------------------------------------------------------------------------
// Geometry. The mark is drawn in its 120×120 SVG units scaled by S (= 100%),
// inside a group whose origin sits at the mark's visual center — so scaling
// the group scales the logo about its center.
// ---------------------------------------------------------------------------
const S = 2.6;
const MID = 60 * S; // vertical center of the mark, in local px
const BARS = [
  { x: 40, half: 22 },
  { x: 52, half: 16 },
  { x: 64, half: 10 },
  { x: 76, half: 4 },
];
const DOT_HOME = 89; // SVG-unit x the dot parks at
const DOT_LEFT = 28; // where it glides to before the reveal sweep

const LOGO_CENTER = { x: 64 * S, y: MID }; // local px of the mark's center
const STAGE_MID_Y = 320;
const MARK_FINAL_X = 400; // lockup: mark center once it has made room
const WORDMARK_X = 490; // lockup: clear of the mark even mid-slide
const SLOGAN_Y = 360; // right below the wordmark

// -- timeline (frames) -------------------------------------------------------
const POP_END = 8; // dot pops in at 200%
const BLINK = [12, 15, 18, 21, 24, 27, 30]; // three blinks
const GLIDE = [34, 48]; // dot glides to the left
const SWEEP = [48, 82]; // dot crosses the bars, pulling them in
const LOCKUP = [82, 92]; // logo slides left, scales 200% -> 100%
const WORD = [90, 184]; // wordmark clip-reveals left -> right, after the mark clears it
const SLOGAN_START = 120; // slogan starts typing

// ---------------------------------------------------------------------------
// The logo: bars + dot in one group, born at 200% in the stage center.
// ---------------------------------------------------------------------------
const logo = new Group({
  x: width / 2,
  y: STAGE_MID_Y,
  offsetX: LOGO_CENTER.x,
  offsetY: LOGO_CENTER.y,
  scaleX: 2,
  scaleY: 2,
});
main.add(logo);

const gradient = {
  strokeLinearGradientStartPoint: { x: 40 * S, y: MID },
  strokeLinearGradientEndPoint: { x: 84 * S, y: MID },
  strokeLinearGradientColorStops: [0, palette.coral, 1, palette.teal],
};

const bars = BARS.map(({ x, half }) => {
  const X = x * S;
  const node = new Line({
    name: "bar",
    points: [X, MID, X, MID],
    strokeWidth: 9 * S,
    lineCap: "round",
    opacity: 0,
    ...gradient,
  });
  logo.add(node);
  return { node, X, unitX: x, half: half * S };
});

const dot = new Circle({
  name: "dot", // a name lets tests find it: probe(comp, ".dot")
  x: DOT_HOME * S,
  y: MID,
  radius: 3.5 * S,
  fill: palette.accent,
  scaleX: 0,
  scaleY: 0,
});
logo.add(dot);

// ---------------------------------------------------------------------------
// The wordmark, behind a clip window that opens left -> right.
// ---------------------------------------------------------------------------
// The clip's left edge sits 8px left of the text at rest, so the "s" is
// never cut — the reveal only ever uncovers to the right.
const wordmarkClip = new Group({
  x: WORDMARK_X,
  y: STAGE_MID_Y,
  clip: { x: -8, y: -90, width: 0, height: 180 },
});
const wordmark = new Text({
  name: "wordmark",
  font: comfortaa.face("700"),
  text: "smoove",
  fontSize: 108,
  fill: palette.fg,
  wrap: "none",
  x: 0,
  y: -74,
});
wordmarkClip.add(wordmark);
main.add(wordmarkClip);

// ---------------------------------------------------------------------------
// The slogan, typed out under the lockup. Content comes from props.
// ---------------------------------------------------------------------------
// Fit-to-box: a long slogan shrinks to stay on one line instead of growing
// past the lockup.
const slogan = new Text({
  x: WORDMARK_X + 24,
  y: SLOGAN_Y,
  text: p().slogan,
  font: comfortaa.face("400"),
  fill: palette.muted,
  width: wordmark.getClientRect().width,
  wrap: "none",
  fitText: { min: 12, max: 100, step: 0.5 },
  typewriter: {
    mode: "letter",
    startFrame: SLOGAN_START,
    durationInFrames: 55,
    cursor: { color: palette.accent },
    fade: true,
  },
});
main.add(slogan);

comp.add(main);

let appliedSlogan = p().slogan;

main.register((frame) => {
  // 1. The dot pops in at 200% and blinks a few times.
  const pop = interpolate(frame, [0, POP_END], [0, 1], {
    easing: Easing.out(Easing.back(2)),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  dot.scaleX(pop);
  dot.scaleY(pop);
  dot.opacity(
    interpolate(frame, [...BLINK], [1, 0.1, 1, 0.1, 1, 0.1, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    }),
  );

  // 2. It glides left, then 3. sweeps right; each bar is pulled in as the
  // dot passes over it (reveal progress is a function of the dot's x).
  const dotUnitX =
    frame < GLIDE[1]
      ? interpolate(frame, [...GLIDE], [DOT_HOME, DOT_LEFT], {
          easing: Easing.inOut(Easing.cubic),
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        })
      : interpolate(frame, [...SWEEP], [DOT_LEFT, DOT_HOME], {
          easing: Easing.inOut(Easing.sin),
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        });
  dot.x(dotUnitX * S);

  for (const bar of bars) {
    // Gate on the sweep so the leftward glide doesn't trigger reveals.
    const raw =
      frame < SWEEP[0]
        ? 0
        : interpolate(dotUnitX, [bar.unitX - 2, bar.unitX + 9], [0, 1], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          });
    const pull = Easing.out(Easing.back(1.8))(raw);
    bar.node.opacity(Math.min(1, raw * 3));
    bar.node.points([bar.X, MID - bar.half * pull, bar.X, MID + bar.half * pull]);
    bar.node.x((1 - pull) * 5 * S); // drifts in toward the dot as it reveals
  }

  // 4 + 5. The finished 200% logo slides left and settles at 100%,
  const settle = interpolate(frame, [...LOCKUP], [0, 1], {
    easing: Easing.inOut(Easing.cubic),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  logo.x(width / 2 + (MARK_FINAL_X - width / 2) * settle);
  logo.scaleX(2 - settle);
  logo.scaleY(2 - settle);

  // 6. ...making room for the wordmark: a clip opens left -> right while the
  // text drifts slightly right into place.
  const reveal = interpolate(frame, [...WORD], [0, 1], {
    easing: Easing.out(Easing.cubic),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  wordmarkClip.clipWidth(reveal * 480);
  wordmark.x(reveal * 20); // small drift right, never left of the clip edge

  // 7 + 8. The slogan types itself (typewriter config above); its content is
  // a prop, editable live in the studio.
  const nextSlogan = p().slogan;
  if (nextSlogan !== appliedSlogan) {
    appliedSlogan = nextSlogan;
    slogan.setText(nextSlogan);
  }
});

export default comp;
