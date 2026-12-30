# Media — Image, Audio, Video

> `Audio`/`Video` ship in `@smoove/media` (they pull in `mediabunny`); `Image`
> stays in `@smoove/core`. Add `@smoove/media` as a dependency to use them.

## Image

`Image` (from `@smoove/core`) is a flex-aware, paint-capable wrapper —
unlike raw `Konva.Image` it takes a `src` string directly (no manual
`HTMLImageElement` load/assign) and supports CSS-`object-fit`-style cropping:

```ts
import { Image } from "@smoove/core";

const cover = new Image({
  width: "100%",
  height: 160,
  src: "https://picsum.photos/seed/smoove/800/320", // or a local asset URL
  objectFit: "cover",     // "cover" | "contain" | "fill" | "none"
  objectPosition: "center", // "center" | "top" | "bottom" | "left" | "right" | "top left" | …
  cornerRadius: 10,
});
```

`cornerRadius` takes one number or `[topLeft, topRight, bottomRight,
bottomLeft]`, and clamps the way CSS does: radii that overflow an edge scale
down together, so `cornerRadius: 9999` on a square box is a disc rather than
a squircle.

### Keep a photo's shape

A stretched face makes a video look cheap, and the viewer sees it at once.
Before you plan a scene around a photo, read its shape:

```bash
npx smoove agent media_info assets/couple.jpg
# assets/couple.jpg: a still image, 3024 by 4032, portrait, as it draws.
```

Take the size from `media_info`, or from the line `asset_add` prints, not
from `sips` or `file`. Phones save an upright photo as a sideways bitmap
plus a rotation tag, and those tools report the sideways size. The browser
and the renderer both apply the tag, so `media_info` reports what will
actually draw.

The photo the user hands you is often not the shape you'd guess: a "couple
photo" can be landscape, square or a tall phone shot. Plan the scene after
reading it, then:

- When the photo is the subject, build its box at the photo's shape. Fix
  one side and derive the other: `height: w * 4032 / 3024`.
- When the box has to be another shape (a full-bleed background, a circle,
  an arch), keep the default `objectFit: "cover"` and aim the crop with
  `objectPosition` so the faces stay in. `"top"` usually keeps them when a
  tall photo goes into a wide box.
- Use `"contain"` when nothing may be cut, like a poster or a document, and
  give the empty bands a backdrop.
- Never `"fill"` a box of another shape, and never scale one axis more than
  the other. `npx smoove agent check` reports both as `layout/stretched`,
  an error once it holds.

Playback and rendering wait for the image to load, so drop it into a
`Flex`/`Block` like any other child, no manual readiness handling needed. One
that fails or takes longer than 10 seconds (`maxWaitInSeconds` on the
`Composition`) doesn't hold playback. `waitForLoad: false` starts playback
without waiting for a decorative image. Use `Image` for full-bleed backgrounds too, not just cropped/flex
covers — `src` also accepts an already-loaded `HTMLImageElement` if you need
manual load control, so there's no need to reach for raw `Konva.Image`.

An image on another host needs an `Access-Control-Allow-Origin` header to load
in the browser. Prefer a local copy (`asset_add` in a studio project). When you
can't have one and the host sends no header, `crossOrigin: null` shows the
image anyway:

```ts
new Image({ width: 320, height: 200, src: remoteUrl, crossOrigin: null });
```

It taints the canvas for as long as its `Sequence` is showing. In the browser,
effects that read pixels are skipped (everything except the default `blur`),
shader transitions become a cross-fade, and `smoove agent snap` and `sheet`
fail on those frames. `check` still runs, and warns about each text whose
contrast it couldn't check there (`layout/contrast-unchecked`). An area the
user marks there still lists its nodes, but its picture is a placeholder.
Server renders ignore the option and are not affected.

A server render leaves out an image it can't load and carries on, with an error in
the log, so read the log or look at the frame before you hand over the file. If you
write your own `loader`, call `fetch(src, { signal: options?.signal })` in it, so a
canceled render ends the request. `options` can be undefined in the browser. A whole
loader to copy: https://smoove.dev/docs/images#write-a-custom-loader

For pixel art, or any small image you scale up with hard edges, set
`imageSmoothingEnabled: false` on its `Sequence`.

## Audio (authoring only — playback wiring, not asset pipeline)

```ts
import { Audio } from "@smoove/media";

main.add(new Audio({
  src: "/audio/track.mp3",
  trimBefore: 30,    // frames trimmed from the start (composition fps)
  trimAfter: 300,    // exclusive frame bound
  loop: false,
  muted: false,
  volume: 0.8,        // 1 = unity; >1 amplifies (e.g. 1.5 for a quiet SFX)
  playbackRate: 1,
}));
```

Instead of the two absolute `trimBefore`/`trimAfter` bounds, you can pass a
`trim` play-window — `{ start, play }` maps to `trimBefore = start`,
`trimAfter = start + play`, so you say "start here, play this long" without
subtracting by hand:

```ts
main.add(new Audio({ src: "/audio/whoosh.mp3", trim: { start: 6, play: 24 } }));
```

`Audio` produces no pixels (no layout/visual props) — it's a Konva node
purely so the engine can mount it inside a `Sequence` and gate it by the
sequence's `[from, from+durationInFrames)` window. `Composition.mixer`
(an `AudioMixer`) is the composition-level bus if you need master
volume/mute across every `Audio`/`Video` node.

### Audio-reactive visuals (`introspect`)

Pass `introspect` and the clip's **real decoded sound** becomes frame-pure
signals on the node — never fake meters from volume automation (automation is
the level you *set*; introspection is the level of the *sound*, and it dips in
a voice-over's pauses where automation stays flat).

```ts
const music = new Audio({ src: musicUrl, introspect: true });           // loudness only
const music = new Audio({ src: musicUrl, introspect: { bands: 24 } });  // + spectrum
```

The readers (all take the **sequence-local frame**, same `f` your updater
receives; `trim`/`loop`/`playbackRate` are mapped for you):

| Reader | Returns |
|---|---|
| `rmsAt(f, { normalized? })` | RMS loudness 0..1 at this frame |
| `peakAt(f, { holdFrames?, normalized? })` | absolute peak; `holdFrames` = max over the trailing window (meter hold bar) |
| `bandsAt(f)` | `Float32Array` of N log-spaced band magnitudes, bass → treble (needs `{ bands: N }`) |
| `noveltyAt(f)` | spectral-flux onset strength 0..1 — spikes on beats (needs bands) |
| `waveform(fromF, toF, buckets)` | static signed `{ min, max }` outline for drawing a waveform |
| `envelope` | `ReadonlySignal<AudioEnvelope \| null>` — the raw tables (`maxRms`, `bands`, …) |

Semantics that matter when authoring:

- **Frame-pure.** The envelope is decoded once *before frame 0* (the
  composition's buffering/render gates wait for it), so scrubbing backwards
  and server renders read identical values. Until it's decoded, readers
  return `0` (or an empty/zeroed array).
- **Pre-fader.** Readings are the file's own loudness, not the mix — multiply
  by your gain for a post-fader meter. `{ normalized: true }` rescales
  against the clip's own loudest moment, so quiet program material still
  fills the meter without hand-tuned gain constants.
- **Costs a real decode** (plus a second fetch of `src` in the browser), so
  enable it only on nodes a visual actually reads. Bands add an FFT fold at
  build time — never per painted frame.

Patterns (visual nodes are core wrappers — see [shapes.md](shapes.md)):

```ts
import { Group, Rect } from "@smoove/core";

// VU meter + peak-hold tick
seq.register((f) => {
  vuFill.width(W * music.rmsAt(f, { normalized: true }));
  vuHold.x(X + W * music.peakAt(f, { holdFrames: 18, normalized: true }));
});

// EQ bars, normalized to the clip's own loudest band (compute the max from
// envelope.get().bands once, not per frame)
seq.register((f) => {
  const bands = music.bandsAt(f);
  bands.forEach((v, k) => eqBars[k]?.height(2 + 200 * Math.min(1, v / maxBand)));
});

// Static waveform: build once when the envelope lands (all-zeros = still decoding)
let drawn = false;
seq.register(() => {
  if (drawn) return;
  const wf = music.waveform(0, TOTAL, 120);
  if (wf.max.every((v) => v === 0)) return;
  drawn = true;
  // size one Rect per bucket from wf.max[i] / wf.min[i]
});

// "Played so far" fill: a bright copy of the waveform inside a Group whose
// clip width tracks the playhead
played.clip({ x: X, y: Y, width: W * (f / TOTAL), height: H });

// Beat-synced motion: threshold the onset curve
if (music.noveltyAt(f) > 0.7) kickScale = 1.2;
```

Per-band peak caps and other trailing-window reads must stay frame-pure: take
a max over `bandsAt(t)` for the trailing frames, never keep decaying state
between frames (see the quantize gotcha in [animation.md](animation.md)).
Working references: the kitchen-sink `audio-visuals`, `eq-spectrum`, and
`audiogram` compositions.

For analysis without a node, `buildEnvelope(src, opts)` and the
`envelopeRmsAt` family are exported as plain functions (they take media-time
seconds, not frames). Pass `signal` in `opts` to cancel the decode: it rejects when
the signal aborts. Advanced escape hatch: `audio.source` / `video.source`
return the live media source, and the default Mediabunny sources expose their
`input` demuxer; read from it, never dispose it.

## Video

```ts
import { Video } from "@smoove/media";

main.add(new Video({
  width: "100%", height: "100%",
  src: "/video/clip.mp4",
  objectFit: "cover",
  cornerRadius: 12,
  trimBefore: 0,
  trimAfter: 180,
  loop: false,
  muted: true,
  volume: 1,
  playbackRate: 1,
}));
```

`Video` mirrors `Image`'s layout/crop props (`width`/`height`/`objectFit`/
`objectPosition`/`cornerRadius`, flex-aware) plus `Audio`'s playback props
(`trimBefore`/`trimAfter`/`loop`/`muted`/`volume`/`playbackRate`). Like
`Image`, playback waits for its first picture unless you set
`waitForLoad: false`.

`startFrom`/`endAt` are deprecated aliases of `trimBefore`/`trimAfter`
(pre-Remotion-v4.0.319 names) — prefer the new names in new code.

## Know a clip's length up front (`probeMedia`)

`probeMedia(src)` reads a file's container metadata (no frame decoding, so
it's cheap) and works on URLs in the browser and file paths in Node. Await it
at module top level, before building the comp, and let real clip lengths
drive the timeline plan (see "Plan the timeline first" in
[sequencing.md](sequencing.md)):

```ts
import { probeMedia } from "@smoove/media";

const meta = await probeMedia(heroClip); // { duration, width, height, hasAudio, ... }

const { hero } = plan({
  hero: { durationInFrames: meta.durationInFrames(fps) }, // floor(duration * fps)
});
```

`durationInFrames(fps)` floors, so the planned window never outruns the
media. Results are memoized per `src`; probing a clip and then mounting it as
a `Video` costs one metadata read. Because the probe runs once at module
load, the values are constants for the life of the comp and frame-purity
holds.

Probe for edit planning too, not just playback: the source's `width`/
`height` drive the reframe below, `hasAudio` tells you whether the cut needs
audio fades, and the duration bounds every trim you compute from a
transcript.

## Editing real footage

"Cut the quiet moments" and "make it vertical" are edits, not placement.

### Cutting

Never cut the footage itself. A cut is one `Video` per kept range, each in
its own `Sequence` with `trimBefore`/`trimAfter` on the original file, back
to back. The whole recording stays in the project, so giving ten seconds back
is a change to a number, not a new export.

For a recording you're editing down, start from the recut template and let
`cut_plan` write the ranges (see [footage.md](footage.md)):

```sh
npx smoove new --title "Lecture short" --template recut --source footage/lecture.mp4
npx smoove agent cut_plan --comp lecture-short --keep 192.4-211,264.2-290.6
```

The template reads `compositions/<id>/cuts.json` and builds the `Series`
below for you. By hand, the pattern is:

```ts
// one Video per kept range, back to back
const keep = [[0, 212], [260, 431], [470, 618]]; // source frames, comp fps
const edit = new Series();
for (const [a, b] of keep) {
  edit.add({ durationInFrames: b - a }, (seq) => {
    const clip = new Video({ src: talkUrl, width: W, height: H, objectFit: "cover", trimBefore: a, trimAfter: b });
    seq.add(clip);
    // short audio fades at both ends, so a cut never clicks
    seq.register((f) => clip.setVolume(interpolate(f, [0, 2, b - a - 2, b - a], [0, 1, 1, 0])));
  });
}
comp.add(edit);
```

Snap every boundary to the composition's frame grid. Convert transcript
seconds once with `Math.round(t * fps)` and use those integers for the trims
and the cue table alike. Sub-frame leftovers add up across many cuts, and
audio and video drift apart. `cut_plan` writes its ranges already snapped.

Keep a recut to 48 ranges or fewer. Every `Video` opens its file when it's
created, and in testing the studio preview drew every cut at 50 and lost
some at 60 (the server render was fine). Past 48, split the edit into more
than one composition; `cut_plan` warns when a plan goes over.

### Reframing 16:9 to 9:16

`objectFit: "cover"` with `objectPosition` picks one fixed crop; it can't pan
or zoom over time. To follow a speaker, size the `Video` to the source at a
base scale that fills the frame height, then set `x`/`y`/`scale` every frame
so a subject point (a face track, or hand-placed keys) stays centred,
clamped so no edge of the source shows:

```ts
const meta = await probeMedia(talkUrl); // 1920x1080
const BASE = H / meta.height; // zoom 1 fills the 1920px-tall frame
const video = new Video({ src: talkUrl, width: meta.width * BASE, height: meta.height * BASE, objectFit: "fill" });
talk.add(video);

talk.register((frame) => {
  const seg = segmentAt(frame);
  const z = seg.index % 2 ? 1.16 : 1; // alternate wide and tight on every cut
  const s = BASE * z;
  const { x: fx, y: fy } = faceAt(frame); // subject point in source px
  video.scaleX(z);
  video.scaleY(z);
  video.x(Math.min(0, Math.max(W - meta.width * s, W / 2 - fx * s)));
  video.y(Math.min(0, Math.max(H - meta.height * s, H * 0.3 - fy * s)));
});
```

Alternating the zoom between wide and tight on every cut turns a jump cut
into a deliberate punch-in. A slow drift-in within each segment keeps a
static lecture shot alive.

### Cutting away: cover the speaker, hide the picture

Visibility controls a `Video`'s picture, never its sound:

- `visible(false)` on the video, or on any group above it, stops the
  picture. Nothing is painted and nothing is decoded.
- The sound follows the `Sequence`'s range, `setMuted()` and `setVolume()`.
  A hidden video keeps talking.
- To silence it, `setMuted(true)`, `setVolume(0)`, or end its range.

So when a graphic takes the screen and the speaker should keep talking, put
the graphics in a later sequence (later `comp.add` paints on top, see
[sequencing.md](sequencing.md)) over an opaque full-frame background, and
hide the speaker's `Video` for the same frames. The voice plays on and the
decoder rests while nobody can see it:

```ts
const onStage = merge(windows); // see "Graphics only while they move"
const covered = (f: number) => onStage.some(([a, b]) => f >= a && f < b);

gfx.register((frame) => stageBg.visible(covered(frame)));
talk.register((frame) => video.visible(!covered(frame))); // picture off, sound on
```

Showing it again seeks straight to the current frame, and a server render
waits for that frame before capturing it. (On `@smoove/media` 0.4.0 and
earlier a hidden video still decodes; the sound is the same either way.)

Two things not to hide with: the `Sequence` itself (its visibility belongs
to the engine, which sets it from the range), and `opacity(0)` (a
transparent video still decodes, so keep fades short). Oversize the stage
background a little if anything shakes the layer.

This skill stops at *authoring* media nodes in a composition. Encoding,
server-side rendering, and asset-pipeline concerns (`@smoove/renderer`) are
out of scope.
