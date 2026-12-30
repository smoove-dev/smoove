# @smoove/cli

## 0.10.2

### Patch Changes

- [#140](https://github.com/smoove-dev/smoove/pull/140) [`2d37331`](https://github.com/smoove-dev/smoove/commit/2d37331338f18e24cd21dcdb857e6651c66caa30) Thanks [@shemi](https://github.com/shemi)! - New projects have a transcript from the start, so a screen reader can read them in `<smoove-player>` and `smoove agent check` doesn't warn with `a11y/no-transcript`.

  The starter composition and the ones `smoove new` writes follow their props:

  ```ts
  transcript: ({ props }) => props.title,
  ```

  A composition made with `smoove new --template recut` takes its transcript from the words in `transcripts/` that the cut keeps. When you change `cuts.json`, the transcript changes with it.

- Updated dependencies []:
  - @smoove/agent@0.10.2
  - @smoove/core@0.10.2
  - @smoove/media@0.10.2
  - @smoove/studio@0.10.2

## 0.10.1

### Patch Changes

- [#136](https://github.com/smoove-dev/smoove/pull/136) [`91b6baf`](https://github.com/smoove-dev/smoove/commit/91b6baf34dba3608db426069709d68d01a5f477e) Thanks [@shemi](https://github.com/shemi)! - Compositions can have a transcript and captions, and `<smoove-player>` presents them. The transcript is there for screen readers at any time. Captions show over the video when the viewer turns them on.

  ```ts
  const comp = new Composition({
    id: "intro",
    fps: 30,
    durationInFrames: 180,
    // What the video says and shows, for screen readers
    transcript: "Meet smoove. Make videos with code. Install it with npm.",
    // Spoken words, shown in time with the video. Keys are frames.
    captions: {
      0: "Meet smoove",
      60: "Make videos with code",
      120: "", // nothing on screen
    },
  });
  ```

  Both can also be a function of the props, async or not. The player runs it when the composition comes on screen and after new props, and `comp.warmUp()` runs it earlier.

  Viewers turn captions on with a new button in the default bar or with the `c` key. The `captions` attribute shows them from the start, and `announce-captions` has a screen reader read them during playback. `captionchange` and `player.state.caption` are there for a display of your own.

  `smoove agent check` warns with `a11y/no-transcript` when a video shows text but has neither field.

- Updated dependencies [[`91b6baf`](https://github.com/smoove-dev/smoove/commit/91b6baf34dba3608db426069709d68d01a5f477e)]:
  - @smoove/core@0.10.1
  - @smoove/agent@0.10.1
  - @smoove/media@0.10.1
  - @smoove/studio@0.10.1

## 0.10.0

### Patch Changes

- Updated dependencies [[`8ed105b`](https://github.com/smoove-dev/smoove/commit/8ed105b32fb76055a7b0d61e8c4771bed02008ea), [`ea13e86`](https://github.com/smoove-dev/smoove/commit/ea13e86143a89034e9936dd73f5b0585bf3dfecd), [`d5c0360`](https://github.com/smoove-dev/smoove/commit/d5c0360d3eba5393550c03aa6481b4e7e9a4965f)]:
  - @smoove/core@0.10.0
  - @smoove/media@0.10.0
  - @smoove/studio@0.10.0
  - @smoove/agent@0.10.0

## 0.9.1

### Patch Changes

- Updated dependencies [[`49c661d`](https://github.com/smoove-dev/smoove/commit/49c661d00310c383dc1e35ab896ef2e80169f379)]:
  - @smoove/core@0.9.1
  - @smoove/agent@0.9.1
  - @smoove/media@0.9.1
  - @smoove/studio@0.9.1

## 0.9.0

### Patch Changes

- Updated dependencies [[`999e1ea`](https://github.com/smoove-dev/smoove/commit/999e1ea3980509feddba4b1ad10dd58a457dacfe), [`eb6712b`](https://github.com/smoove-dev/smoove/commit/eb6712b70014ac9c70de9b13483aef04be16b5be), [`455ccb3`](https://github.com/smoove-dev/smoove/commit/455ccb3e1c5d10681f0e987b845f2c05d938763e), [`6037d66`](https://github.com/smoove-dev/smoove/commit/6037d665e5b9b71fe8a8a873a7f817b84ca9929f)]:
  - @smoove/media@0.9.0
  - @smoove/core@0.9.0
  - @smoove/studio@0.9.0
  - @smoove/agent@0.9.0

## 0.8.0

### Patch Changes

- Updated dependencies [[`43968c3`](https://github.com/smoove-dev/smoove/commit/43968c3bb445b8b439ec9237a780de959ec5d146), [`3263853`](https://github.com/smoove-dev/smoove/commit/32638536e2944c410db3a71c9996ac59abb551ea), [`801f0c8`](https://github.com/smoove-dev/smoove/commit/801f0c83a9336da7bfc39c4456d847d977b58737), [`6b34c29`](https://github.com/smoove-dev/smoove/commit/6b34c296ed8ec783ba9d82b59436fca562da2a3f), [`6c33a82`](https://github.com/smoove-dev/smoove/commit/6c33a82debc79eb64eab4d269033f71b2970b085), [`afbe311`](https://github.com/smoove-dev/smoove/commit/afbe311635fbba0703f292edb24eb986675de529), [`fd56442`](https://github.com/smoove-dev/smoove/commit/fd5644234da6ed7e32d1f038c551e974013a7e7f), [`8ece51d`](https://github.com/smoove-dev/smoove/commit/8ece51d4572f88e581f13a6ca47f9b7d5f3333fc), [`f700002`](https://github.com/smoove-dev/smoove/commit/f700002c48c410962f2cd7f76cca889affac7f9b), [`7eaded6`](https://github.com/smoove-dev/smoove/commit/7eaded6e804128f6510f0b6e518952e090980af8)]:
  - @smoove/core@0.8.0
  - @smoove/media@0.8.0
  - @smoove/studio@0.8.0
  - @smoove/agent@0.8.0

## 0.7.0

### Patch Changes

- [#94](https://github.com/smoove-dev/smoove/pull/94) [`36e7119`](https://github.com/smoove-dev/smoove/commit/36e71197a3f65390b1729fb654ffb454fccaea97) Thanks [@shemi](https://github.com/shemi)! - `renderFrames` and `renderStill` no longer need the video encoder. `@smoove/renderer` now installs and renders frames on Node 20 and on Alpine, where `node-av` has no build. The encoder loads the first time you write a video, decode a `Video`, or analyze compressed audio. If it can't load, the error says what is missing.

  `@mediabunny/server`, which brings `node-av`, is now an optional dependency. Package managers install it by default, so nothing changes unless you leave optional dependencies out.

  `@smoove/cli` treats the encoder the same way, so it also installs on Node 20. Its image and file info commands work there. Mapping the audio of a WAV file works there too. The commands that decode video or compressed audio give an error that says what is missing.

  **Breaking:** `setupServerRendering()` and `@smoove/renderer/register` no longer make Mediabunny ready for your own code. If you decode or encode with Mediabunny directly in Node, await `registerServerMedia()` first. It now returns a promise. A custom video source that uses Mediabunny should await it in its `load()`.

  ```ts
  import { registerServerMedia } from "@smoove/renderer";

  await registerServerMedia();
  ```

  A frame that shows a `Video` that fails to load now throws, also with a custom source or when you call `comp.renderFrame()` yourself. Before, the render waited forever. Frames without the video still render afterwards.

- Updated dependencies [[`36e7119`](https://github.com/smoove-dev/smoove/commit/36e71197a3f65390b1729fb654ffb454fccaea97), [`83a29c2`](https://github.com/smoove-dev/smoove/commit/83a29c24f3f5a8e42746a5b029c7162a5b6a55c9), [`0e9d2df`](https://github.com/smoove-dev/smoove/commit/0e9d2dfd6002c91855c689fb6b57d18e7c0783ca), [`11e72a9`](https://github.com/smoove-dev/smoove/commit/11e72a9313105fde7cc637f956c0626093d8abd6)]:
  - @smoove/core@0.7.0
  - @smoove/media@0.7.0
  - @smoove/studio@0.7.0
  - @smoove/agent@0.7.0

## 0.6.0

### Patch Changes

- Updated dependencies [[`af347f7`](https://github.com/smoove-dev/smoove/commit/af347f71d2b86d38b278442288ca4b3e0c1ddd66)]:
  - @smoove/studio@0.6.0
  - @smoove/media@0.6.0
  - @smoove/agent@0.6.0

## 0.5.6

### Patch Changes

- Updated dependencies []:
  - @smoove/agent@0.5.6
  - @smoove/media@0.5.6
  - @smoove/studio@0.5.6

## 0.5.5

### Patch Changes

- Updated dependencies []:
  - @smoove/agent@0.5.5
  - @smoove/media@0.5.5
  - @smoove/studio@0.5.5

## 0.5.4

### Patch Changes

- Updated dependencies [[`cc01582`](https://github.com/smoove-dev/smoove/commit/cc0158228a8d2e2693c7b19c9146721240425c07)]:
  - @smoove/studio@0.5.4
  - @smoove/agent@0.5.4
  - @smoove/media@0.5.4

## 0.5.3

### Patch Changes

- [#54](https://github.com/smoove-dev/smoove/pull/54) [`54a320b`](https://github.com/smoove-dev/smoove/commit/54a320b2552e1eaa00b622647c70c895d926dec7) Thanks [@shemi](https://github.com/shemi)! - Media tools for coding agents: bring footage into a project whole, map its audio and picture, see it as contact sheets, transcribe it (locally or through an API), and plan a recut that plays ranges of the original file, with `smoove new --template recut` and `cut_plan`. Asset tools search Openverse, add images and sounds with their credits, and take screenshots of pages.

  The agent package gains the media tools' result types and paths, and `captureScreenshot` in its server entry.

- [#54](https://github.com/smoove-dev/smoove/pull/54) [`54a320b`](https://github.com/smoove-dev/smoove/commit/54a320b2552e1eaa00b622647c70c895d926dec7) Thanks [@shemi](https://github.com/shemi)! - Photos keep their shape. `npx smoove agent check` has a new `layout/stretched` finding for a picture or video drawn at a different shape from its source, by `objectFit: "fill"` in a box of another shape or by scaling one axis more than the other. It's an error once it holds. Scale on a scene's own layer, like a `flip` transition, doesn't count.

  `media_info` now reads still images too, and reports a photo's size and shape as it draws, with a phone's rotation tag applied. Videos report their shape as well, and `asset_add` names it when it adds a picture.

- Updated dependencies [[`54a320b`](https://github.com/smoove-dev/smoove/commit/54a320b2552e1eaa00b622647c70c895d926dec7), [`54a320b`](https://github.com/smoove-dev/smoove/commit/54a320b2552e1eaa00b622647c70c895d926dec7)]:
  - @smoove/agent@0.5.3
  - @smoove/media@0.5.3
  - @smoove/studio@0.5.3

## 0.5.2

### Patch Changes

- Updated dependencies []:
  - @smoove/agent@0.5.2
  - @smoove/studio@0.5.2

## 0.5.1

### Patch Changes

- [#51](https://github.com/smoove-dev/smoove/pull/51) [`2c0d29e`](https://github.com/smoove-dev/smoove/commit/2c0d29e6e7a6772993a923bdf5588144671d6c75) Thanks [@shemi](https://github.com/shemi)! - Fixes from building a 30-second explainer in a fresh studio project.

  - `npx smoove agent check` no longer fails with "Maximum update depth exceeded" on a long composition. The contrast sweep drove the studio's React views through every sample; the studio now holds them while a check, snapshot or sheet draws frames, and they catch up once afterwards.
  - `appearsBy(selector, at)` passes when every match has been visible on some frame up to `at`, so a caption that fades out before `beats.hook.end` still counts. When a shared selector has a match that comes later, the finding says so and suggests a name of its own.
  - The contrast check leaves a Text that's partway through a fade for the frames where it holds, so a fade in or out no longer needs an allow entry.
  - A contact sheet's tile for a beat is two thirds of the way from its settled frame to its last frame before the next beat, instead of that last frame, so a scene that fades out shows up whole. Beats gain `heldTo`, the last frame of that held stretch, which the checks use as before.
  - After a hot reload that changes a composition's props schema, the studio fits the props someone edited to the new schema: dropped keys go, new keys get their defaults, and edits to keys that stay are kept.
  - `smoove test` hands its arguments to Vitest (`smoove test compositions/intro -t checks --reporter=default`), and a test gets a minute by default, so a check sweep over a long composition doesn't time out.

- Updated dependencies [[`2c0d29e`](https://github.com/smoove-dev/smoove/commit/2c0d29e6e7a6772993a923bdf5588144671d6c75)]:
  - @smoove/agent@0.5.1
  - @smoove/studio@0.5.1

## 0.5.0

### Minor Changes

- [#46](https://github.com/smoove-dev/smoove/pull/46) [`bf5e04f`](https://github.com/smoove-dev/smoove/commit/bf5e04ffb1c27b9176cebd7557f5eb807aeffe2f) Thanks [@shemi](https://github.com/shemi)! - The `smoove` command moves to its own package, `@smoove/cli`, and gets commands for people as well as agents: `smoove start` runs the studio (`--prod` serves the build), `smoove build` builds it, `smoove new` creates a composition folder with a title card (it asks for the title, id, group, description, format and length, or takes them as flags), `smoove test` runs the compositions' tests, and `smoove render` renders.

  The agent commands move under `smoove agent`: `smoove agent start` (the background start), `stop`, `status`, `seek`, `snap`, `sheet`, `timeline`, `context`, `check`, `render_status` and `mcp`. The old spellings, like `smoove snap`, now point at the new ones. The MCP tool names don't change, and `new` joins them.

  `@smoove/agent` keeps the bridge between the studio and the command, and no longer ships a `smoove` binary. Existing projects add `@smoove/cli` as a dev dependency and change `npx smoove snap` to `npx smoove agent snap`, and `.mcp.json` to `["smoove", "agent", "mcp"]`.

### Patch Changes

- [#44](https://github.com/smoove-dev/smoove/pull/44) [`6aa4d05`](https://github.com/smoove-dev/smoove/commit/6aa4d053bf7ecd8f167e709259800e42b1fdbe5c) Thanks [@shemi](https://github.com/shemi)! - `smoove agent check`: one command that sweeps a composition for what you'd otherwise catch by watching, and names the node, frames, beat and source line of each finding. It lints the project for code that breaks scrubbing, then, in the studio's headless tab, compares jumped-to frames with playback, finds layout children moved by x or y, text cut by an ellipsis or running off the canvas, low contrast against what's really behind the text, colors and fonts outside the declared palette, frozen stretches, and the intents in a composition's checks file. `@smoove/core/testing` gains `runChecks`, `defineChecks` and the intents `appearsBy`, `before`, `staysInFrame` and `keepsMoving`, so a test can hold a composition to the same checks. `@smoove/core` exports `parseColor`, `contrastRatio` and `relativeLuminance`. A studio registry entry takes an optional `checks` import.

- [#41](https://github.com/smoove-dev/smoove/pull/41) [`c5bb99c`](https://github.com/smoove-dev/smoove/commit/c5bb99ce9abc55596d08d657ab4667396d34e15c) Thanks [@shemi](https://github.com/shemi)! - The `smoove` command. Run it from a studio project: `smoove agent start` runs the dev server in the background and prints the URL to give the user, `smoove agent snap` and `smoove agent sheet` write a frame or a contact sheet (one tile per beat) as a PNG, `smoove agent timeline` lists the beats and sequences in frames, `smoove agent seek` moves the user's playhead, and `smoove render` renders through the studio's queue. Every command takes `--json`. A request about a composition nobody has open goes to a headless Chrome the dev server starts on its own, so looking never changes what the user sees.

  In core, `plan()` names each marker after its key (`marker.name`), and a composition takes its plan with `new Composition({ plan })` or `comp.setPlan()`, so tools can find each beat. In the preview, a video that's still loading now holds `renderFrame()` until it can draw the requested frame.

- [#45](https://github.com/smoove-dev/smoove/pull/45) [`9d6ce76`](https://github.com/smoove-dev/smoove/commit/9d6ce7651ebb4d8470643f9c9bcec4773b2a14ab) Thanks [@shemi](https://github.com/shemi)! - `smoove agent mcp`: the `smoove` commands as MCP tools, over standard input and output, for agents that prefer tools over a shell. Each tool carries its command's name and options and returns the command's own output; `snap` and `sheet` hand back the image itself. The command line and the server now run every command from one shared definition, so they can't drift apart. The studio template registers the server in `.mcp.json` and pre-approves the read-only tools; `seek` and `render` still ask.

- [#43](https://github.com/smoove-dev/smoove/pull/43) [`d2ea504`](https://github.com/smoove-dev/smoove/commit/d2ea504c7e9680da968b531b6f4b54e2ca43bf8c) Thanks [@shemi](https://github.com/shemi)! - Point at things in the studio. Drag a rectangle over the frame, and `smoove agent context` tells the agent what you marked: the frame and its beat, an image of the frame with your rectangle on it, and every node more than 60 percent inside, smallest first, with its name, type, text, box and the file and line that created it. Reading the mark clears it from the stage.

  In development, the Vite plugin tags each node created in a project file with where it was created, so even an unnamed node leads straight to its line. Production builds are untouched.

- Updated dependencies [[`bf5e04f`](https://github.com/smoove-dev/smoove/commit/bf5e04ffb1c27b9176cebd7557f5eb807aeffe2f), [`a5ef1f7`](https://github.com/smoove-dev/smoove/commit/a5ef1f7687310f6047cd5c8a14073c0315a69bfc), [`6aa4d05`](https://github.com/smoove-dev/smoove/commit/6aa4d053bf7ecd8f167e709259800e42b1fdbe5c), [`c5bb99c`](https://github.com/smoove-dev/smoove/commit/c5bb99ce9abc55596d08d657ab4667396d34e15c), [`9d6ce76`](https://github.com/smoove-dev/smoove/commit/9d6ce7651ebb4d8470643f9c9bcec4773b2a14ab), [`d2ea504`](https://github.com/smoove-dev/smoove/commit/d2ea504c7e9680da968b531b6f4b54e2ca43bf8c), [`bf5e04f`](https://github.com/smoove-dev/smoove/commit/bf5e04ffb1c27b9176cebd7557f5eb807aeffe2f), [`c7325ad`](https://github.com/smoove-dev/smoove/commit/c7325ad40c0241a5e82be49508aa5f83073074f2)]:
  - @smoove/agent@0.5.0
  - @smoove/studio@0.5.0
