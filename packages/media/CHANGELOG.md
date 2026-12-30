# @smoove/media

## 0.10.2

### Patch Changes

- Updated dependencies []:
  - @smoove/core@0.10.2

## 0.10.1

### Patch Changes

- Updated dependencies [[`91b6baf`](https://github.com/smoove-dev/smoove/commit/91b6baf34dba3608db426069709d68d01a5f477e)]:
  - @smoove/core@0.10.1

## 0.10.0

### Minor Changes

- [#133](https://github.com/smoove-dev/smoove/pull/133) [`8ed105b`](https://github.com/smoove-dev/smoove/commit/8ed105b32fb76055a7b0d61e8c4771bed02008ea) Thanks [@shemi](https://github.com/shemi)! - Breaking: `play()` and `autoplay` now wait for every `Image` and `Video` in the composition, not only for fonts. Playback used to start, and could end, before the pictures arrived. The first frame stays visible during the wait, and a file that fails doesn't hold it up.

  One file can hold playback for at most 10 seconds. This also applies to fonts, which used to hide the video for as long as they took. Change the limit with `maxWaitInSeconds`, or don't wait for one image or video:

  ```ts
  new Composition({
    id: "intro",
    fps: 30,
    durationInFrames: 180,
    maxWaitInSeconds: 3,
  });
  new Image({ src: "/texture.jpg", waitForLoad: false });
  ```

  The player now sends `waiting` when it starts to load files and `canplay` when it is ready, and has `state.buffering` for custom controls. Pressing play again during the wait cancels the start. `state.playPending` and `comp.isPlayPending` say when that is possible.

  `comp.registerAsset()` takes options: `label`, `hidesScene` and `maxWaitInSeconds`. It returns a promise that gives `false` when the wait ran out. `comp.whenReady()` now also resolves when the composition is destroyed.

  A large image no longer drops a frame when it first appears during playback.

### Patch Changes

- [#135](https://github.com/smoove-dev/smoove/pull/135) [`ea13e86`](https://github.com/smoove-dev/smoove/commit/ea13e86143a89034e9936dd73f5b0585bf3dfecd) Thanks [@shemi](https://github.com/shemi)! - `<smoove-player>` can play a list of compositions. Give it functions that each build one:

  ```ts
  player.playlist = [
    () => createIntro(),
    () => createStory(),
    () => createOutro(),
  ];
  ```

  The next composition is built, loaded and drawn while the current one plays, so the switch shows no empty frame. Volume, mute, speed and fullscreen carry over. Move with `next()`, `previous()` and `goTo(index)`, with the new buttons in the default bar, or with Shift+N and Shift+P. `loop` repeats the list, `no-auto-advance` stops after each composition, and `prepare-ahead` sets how many to prepare.

  New events are `itemchange` and `itemended`. `player.state` has `index` and `count`, and `error` has the `index` of the composition that failed.

  Destroying a composition now also closes its audio context. A page that kept creating compositions with sound used to leave every one of them open.

- Updated dependencies [[`8ed105b`](https://github.com/smoove-dev/smoove/commit/8ed105b32fb76055a7b0d61e8c4771bed02008ea), [`d5c0360`](https://github.com/smoove-dev/smoove/commit/d5c0360d3eba5393550c03aa6481b4e7e9a4965f)]:
  - @smoove/core@0.10.0

## 0.9.1

### Patch Changes

- Updated dependencies [[`49c661d`](https://github.com/smoove-dev/smoove/commit/49c661d00310c383dc1e35ab896ef2e80169f379)]:
  - @smoove/core@0.9.1

## 0.9.0

### Minor Changes

- [#119](https://github.com/smoove-dev/smoove/pull/119) [`6037d66`](https://github.com/smoove-dev/smoove/commit/6037d665e5b9b71fe8a8a873a7f817b84ca9929f) Thanks [@shemi](https://github.com/shemi)! - Breaking: smoove no longer brings all of Konva with it. It imports Konva's core and
  only the shapes your app uses, which makes browser bundles smaller. A small app
  that imports only `@smoove/core` went from 83 KB to 60 KB, minified and gzipped,
  and the starter template from 97 KB to 80 KB.

  If your app uses `Konva.Transformer`, `Konva.Filters`, shapes on `window.Konva`, or
  creates nodes from JSON, import Konva yourself, once, before you use them:

  ```ts
  import "konva";
  ```

  Apps that already have `import Konva from "konva"` need no change. They keep all of
  Konva in their bundle.

  In a `?comp-url` composition, a `konva/lib/...` import that the player's Konva
  doesn't have, such as `Factory` or `SceneCanvas`, now fails the build. It used to
  bundle a second Konva.

  If your Vite config lists a smoove package in `optimizeDeps.exclude`, remove it.
  In dev it would load a second copy of Konva.

### Patch Changes

- [#116](https://github.com/smoove-dev/smoove/pull/116) [`999e1ea`](https://github.com/smoove-dev/smoove/commit/999e1ea3980509feddba4b1ad10dd58a457dacfe) Thanks [@shemi](https://github.com/shemi)! - A video or sound that is destroyed, or whose render is aborted, while its local file is still opening now closes that file. This includes the loudness analysis of an `Audio` with `introspect`. Before, the file stayed open, so a render server that runs for a long time could run out of file handles.

- [#117](https://github.com/smoove-dev/smoove/pull/117) [`455ccb3`](https://github.com/smoove-dev/smoove/commit/455ccb3e1c5d10681f0e987b845f2c05d938763e) Thanks [@shemi](https://github.com/shemi)! - Aborting a render no longer breaks other renders of the same composition that show a video. They used to fail with "render aborted" too. Now the video requests stay open until the last of those renders ends. A render that starts right after the abort works as well.

  A render also no longer waits for the videos and images of another render that was aborted, unless it shows them itself.

  A `renderFrames` generator that you started and then dropped no longer keeps its composition in memory through the `signal` you passed. It stops counting as a running render once it is garbage collected.

- Updated dependencies [[`eb6712b`](https://github.com/smoove-dev/smoove/commit/eb6712b70014ac9c70de9b13483aef04be16b5be), [`455ccb3`](https://github.com/smoove-dev/smoove/commit/455ccb3e1c5d10681f0e987b845f2c05d938763e), [`6037d66`](https://github.com/smoove-dev/smoove/commit/6037d665e5b9b71fe8a8a873a7f817b84ca9929f)]:
  - @smoove/core@0.9.0

## 0.8.0

### Patch Changes

- [#108](https://github.com/smoove-dev/smoove/pull/108) [`43968c3`](https://github.com/smoove-dev/smoove/commit/43968c3bb445b8b439ec9237a780de959ec5d146) Thanks [@shemi](https://github.com/shemi)! - Destroying a `Video` while its file loads, or during a seek, no longer makes a server render wait forever. The frame finishes without the video, and later frames render.

  Related fixes:

  - Suspending the composition while a video loads no longer makes a render wait, and a render of a suspended composition no longer opens the video again.
  - Destroying an `Audio` that uses `introspect` stops its download. When its server can't be reached, the frame no longer waits, and the requests end. `buildEnvelope` takes a `signal`: aborting it stops the download and rejects, also when the server never answers.
  - A `play()` that waits for assets no longer starts the clock after the composition was destroyed.
  - Destroying or suspending media while it loads no longer logs a failed load.

- [#111](https://github.com/smoove-dev/smoove/pull/111) [`8ece51d`](https://github.com/smoove-dev/smoove/commit/8ece51d4572f88e581f13a6ca47f9b7d5f3333fc) Thanks [@shemi](https://github.com/shemi)! - `spring`, `measureSpring` and `defaultSpringConfig` are now in `@smoove/core`, next to `interpolate`. `@smoove/transitions` still exports them, so your imports keep working.

  `spring` takes a `delay` in frames. It holds its first value until then, which makes a stagger one number:

  ```ts
  const s = spring({ frame, fps, delay: i * 5 });
  ```

  Every node takes an `origin`: the point it scales and rotates around, like `transform-origin` in CSS. Pass a side or corner, or a pair in pixels or percent. It never changes where a `Flex` or `Block` places the node, and it follows the node's size.

  ```ts
  const card = new Block({ width: 320, height: 200, origin: "center" });
  card.scale({ x: s, y: s });
  ```

  `config.overshootClamping` now works. It was accepted and ignored before. With `true`, a `spring` or `springTiming` stops at its target the first time it gets there. It also settles sooner, so a `springTiming` that sets it without a `durationInFrames` makes a shorter transition than before.

  A reversed `spring` now also holds its first value on frames before 0. A `durationInFrames` of 0 jumps to the end value.

  `spring` now throws an error that names the option when it can't work with a value. A `durationRestThreshold` of 0 with `reverse` or `durationInFrames` used to hang. A `frame` of `NaN`, and a `durationInFrames` that is negative, `NaN` or infinite, used to return a number.

- Updated dependencies [[`43968c3`](https://github.com/smoove-dev/smoove/commit/43968c3bb445b8b439ec9237a780de959ec5d146), [`3263853`](https://github.com/smoove-dev/smoove/commit/32638536e2944c410db3a71c9996ac59abb551ea), [`afbe311`](https://github.com/smoove-dev/smoove/commit/afbe311635fbba0703f292edb24eb986675de529), [`8ece51d`](https://github.com/smoove-dev/smoove/commit/8ece51d4572f88e581f13a6ca47f9b7d5f3333fc), [`f700002`](https://github.com/smoove-dev/smoove/commit/f700002c48c410962f2cd7f76cca889affac7f9b), [`7eaded6`](https://github.com/smoove-dev/smoove/commit/7eaded6e804128f6510f0b6e518952e090980af8)]:
  - @smoove/core@0.8.0

## 0.7.0

### Minor Changes

- [#97](https://github.com/smoove-dev/smoove/pull/97) [`83a29c2`](https://github.com/smoove-dev/smoove/commit/83a29c24f3f5a8e42746a5b029c7162a5b6a55c9) Thanks [@shemi](https://github.com/shemi)! - A server render no longer retries forever when a `Video` or `Audio` is on a server that can't be reached. After four failed requests in a row that bring no data, the frame or the export throws an error that names the file. A connection that drops now and then is fine as long as data keeps coming. A file the server refuses, such as a 404, fails on the first request. A server that accepts the connection and then never answers can still hold a render for a long time.

  This also covers a server that goes away in the middle of a render. Once the server is back, the same composition renders again. A video that failed to load is loaded again on the next frame that shows it.

  **Breaking:** in a server render, a `Video` whose seek fails now fails the frame. Before, the error was only logged and the frame kept an older picture. This includes custom video sources: when `seek()` rejects, `renderFrame()` rejects with the same error. An export that used to finish with wrong frames can throw now. To keep the old behavior in a custom source, catch the error in its `seek()` and resolve.

  Errors about a file on a server leave out the password and the query string of its URL.

  An `Audio` with `introspect` on is not covered yet: analyzing its file still retries without a limit.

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

- [#95](https://github.com/smoove-dev/smoove/pull/95) [`11e72a9`](https://github.com/smoove-dev/smoove/commit/11e72a9313105fde7cc637f956c0626093d8abd6) Thanks [@shemi](https://github.com/shemi)! - `Flex` and `Block` skip their layout on frames where nothing it depends on changed. Text is no longer measured again while a slide holds still, fades, scales, moves as a whole or types itself out. Compositions come out the same, and there is nothing to turn on.

  If you wrote a node with its own `_kmMeasure`, its layout still runs every frame. Say what the size depends on and it can be skipped too:

  ```ts
  class Badge extends Konva.Group implements KMLayoutNode {
    // ...
    _kmLayoutInputs(note: (value: unknown) => void) {
      note(this.label);
    }
  }
  ```

- Updated dependencies [[`36e7119`](https://github.com/smoove-dev/smoove/commit/36e71197a3f65390b1729fb654ffb454fccaea97), [`83a29c2`](https://github.com/smoove-dev/smoove/commit/83a29c24f3f5a8e42746a5b029c7162a5b6a55c9), [`0e9d2df`](https://github.com/smoove-dev/smoove/commit/0e9d2dfd6002c91855c689fb6b57d18e7c0783ca), [`11e72a9`](https://github.com/smoove-dev/smoove/commit/11e72a9313105fde7cc637f956c0626093d8abd6)]:
  - @smoove/core@0.7.0

## 0.6.0

### Patch Changes

- Updated dependencies [[`7bad6fc`](https://github.com/smoove-dev/smoove/commit/7bad6fcb102eecb8e5b90282fa97ce0124199710), [`7bad6fc`](https://github.com/smoove-dev/smoove/commit/7bad6fcb102eecb8e5b90282fa97ce0124199710), [`af347f7`](https://github.com/smoove-dev/smoove/commit/af347f71d2b86d38b278442288ca4b3e0c1ddd66), [`b3b956a`](https://github.com/smoove-dev/smoove/commit/b3b956ab6f9f68d27e6492a5f02b9613d054df5c), [`69295fd`](https://github.com/smoove-dev/smoove/commit/69295fdf567d2f652b0ca991e318d5edfc5acd3e), [`5243b8d`](https://github.com/smoove-dev/smoove/commit/5243b8d1a5262e92acd7b77e59365ea0d31c6029), [`7bad6fc`](https://github.com/smoove-dev/smoove/commit/7bad6fcb102eecb8e5b90282fa97ce0124199710)]:
  - @smoove/core@0.6.0

## 0.5.6

### Patch Changes

- Updated dependencies [[`104ba9e`](https://github.com/smoove-dev/smoove/commit/104ba9ec058277ab1cd89ae25483b92d92dd9cb4), [`cd6be85`](https://github.com/smoove-dev/smoove/commit/cd6be8544f1b0286a39803b43704bfed9e7cd437)]:
  - @smoove/core@0.5.6

## 0.5.5

### Patch Changes

- Updated dependencies [[`a21b0fc`](https://github.com/smoove-dev/smoove/commit/a21b0fc6a2a6647521b26a674f784c520d0aa31c)]:
  - @smoove/core@0.5.5

## 0.5.4

### Patch Changes

- Updated dependencies [[`cc01582`](https://github.com/smoove-dev/smoove/commit/cc0158228a8d2e2693c7b19c9146721240425c07)]:
  - @smoove/core@0.5.4

## 0.5.3

### Patch Changes

- Updated dependencies [[`54a320b`](https://github.com/smoove-dev/smoove/commit/54a320b2552e1eaa00b622647c70c895d926dec7)]:
  - @smoove/core@0.5.3

## 0.5.2

### Patch Changes

- Updated dependencies [[`9ebd2b3`](https://github.com/smoove-dev/smoove/commit/9ebd2b3a0f3b574d177682fc9d5adfc08d695148)]:
  - @smoove/core@0.5.2

## 0.5.1

### Patch Changes

- Updated dependencies [[`2c0d29e`](https://github.com/smoove-dev/smoove/commit/2c0d29e6e7a6772993a923bdf5588144671d6c75)]:
  - @smoove/core@0.5.1

## 0.5.0

### Patch Changes

- [#39](https://github.com/smoove-dev/smoove/pull/39) [`a5ef1f7`](https://github.com/smoove-dev/smoove/commit/a5ef1f7687310f6047cd5c8a14073c0315a69bfc) Thanks [@shemi](https://github.com/shemi)! - A coding agent can now see the studio. The new `@smoove/agent` package is a dev-server bridge: while the studio runs, an agent asks the open tab for its status, moves it to a composition and frame, and gets a frame back as a PNG under `.smoove/snaps/`, drawn by the real tab without moving the user's playhead. `@smoove/vite` mounts the bridge in development (turn it off with `smoove({ agent: false })`), it writes `.smoove/agent.json` with the URL and a per-run token, and `<Studio>` connects to it unless you pass `agent={false}`. In the preview, a seeking video now holds `renderFrame()` until the right frame lands, so a snapshot shows the video at the requested frame.

- [#41](https://github.com/smoove-dev/smoove/pull/41) [`c5bb99c`](https://github.com/smoove-dev/smoove/commit/c5bb99ce9abc55596d08d657ab4667396d34e15c) Thanks [@shemi](https://github.com/shemi)! - The `smoove` command. Run it from a studio project: `smoove agent start` runs the dev server in the background and prints the URL to give the user, `smoove agent snap` and `smoove agent sheet` write a frame or a contact sheet (one tile per beat) as a PNG, `smoove agent timeline` lists the beats and sequences in frames, `smoove agent seek` moves the user's playhead, and `smoove render` renders through the studio's queue. Every command takes `--json`. A request about a composition nobody has open goes to a headless Chrome the dev server starts on its own, so looking never changes what the user sees.

  In core, `plan()` names each marker after its key (`marker.name`), and a composition takes its plan with `new Composition({ plan })` or `comp.setPlan()`, so tools can find each beat. In the preview, a video that's still loading now holds `renderFrame()` until it can draw the requested frame.

- Updated dependencies [[`6aa4d05`](https://github.com/smoove-dev/smoove/commit/6aa4d053bf7ecd8f167e709259800e42b1fdbe5c), [`c5bb99c`](https://github.com/smoove-dev/smoove/commit/c5bb99ce9abc55596d08d657ab4667396d34e15c), [`bf5e04f`](https://github.com/smoove-dev/smoove/commit/bf5e04ffb1c27b9176cebd7557f5eb807aeffe2f)]:
  - @smoove/core@0.5.0

## 0.4.2

### Patch Changes

- Updated dependencies [[`5b2420d`](https://github.com/smoove-dev/smoove/commit/5b2420da72645d8c30c4bd90a2e9f9b93c151f44)]:
  - @smoove/core@0.4.2

## 0.4.1

### Patch Changes

- [#34](https://github.com/smoove-dev/smoove/pull/34) [`cc4cd88`](https://github.com/smoove-dev/smoove/commit/cc4cd88ee6416aaf6989a280fa9e509a2634644b) Thanks [@shemi](https://github.com/shemi)! - A hidden `Video` stops decoding. When the video, or any group above it, is `visible(false)`, it skips the seek and decode for that frame, since nothing would paint it. Its sound plays on: audio follows the sequence range, `setMuted()` and `setVolume()`, never visibility.

  That makes hiding the cheap way to cut away from footage. Put a full-screen graphic over the speaker and hide their `Video`, and the voice keeps going while the decoder rests. Showing it again seeks straight to the current frame, and a server render still waits for that frame before capturing it.

- Updated dependencies [[`cc4cd88`](https://github.com/smoove-dev/smoove/commit/cc4cd88ee6416aaf6989a280fa9e509a2634644b), [`cc4cd88`](https://github.com/smoove-dev/smoove/commit/cc4cd88ee6416aaf6989a280fa9e509a2634644b), [`cc4cd88`](https://github.com/smoove-dev/smoove/commit/cc4cd88ee6416aaf6989a280fa9e509a2634644b), [`cc4cd88`](https://github.com/smoove-dev/smoove/commit/cc4cd88ee6416aaf6989a280fa9e509a2634644b)]:
  - @smoove/core@0.4.1

## 0.4.0

### Patch Changes

- [#32](https://github.com/smoove-dev/smoove/pull/32) [`7afbe52`](https://github.com/smoove-dev/smoove/commit/7afbe528fb59a5615c8c8dc522c290d5c54d70af) Thanks [@shemi](https://github.com/shemi)! - `width()` and `height()` now size every node, inside a layout or not.

  Setting a size is the size you want, and a `Flex` or `Block` reflows around it
  on the same frame. It takes pixels, a percentage, or `"auto"` to hand the size
  back to the layout:

  ```ts
  seq.register((frame) => {
    card.width(`${40 + frame}%`);
    hero.height(320);
    badge.width("auto");
  });
  ```

  Reading always returns the laid-out size in pixels, and a read right after a
  set already sees the new layout.

  This replaces the `flexWidth` and `flexHeight` attrs. Layout no longer reads
  them, and setting one logs a warning that points at `width()` or `height()`.
  Change `node.setAttr("flexWidth", 600)` to `node.width(600)`.

  A percentage on a root `Flex` or `Block` (one added straight to a `Sequence`)
  is now a share of the composition, so `width: "100%"` fills the frame. It used
  to be ignored. A root `Flex` that hugs its content also reports that size from
  `width()`, where it used to read 0.

- Updated dependencies [[`7afbe52`](https://github.com/smoove-dev/smoove/commit/7afbe528fb59a5615c8c8dc522c290d5c54d70af), [`db1ff40`](https://github.com/smoove-dev/smoove/commit/db1ff40dde7e490867d1f344b78389c5ceec2326), [`7afbe52`](https://github.com/smoove-dev/smoove/commit/7afbe528fb59a5615c8c8dc522c290d5c54d70af), [`7afbe52`](https://github.com/smoove-dev/smoove/commit/7afbe528fb59a5615c8c8dc522c290d5c54d70af)]:
  - @smoove/core@0.4.0

## 0.3.6

### Patch Changes

- Updated dependencies [[`8e7bbc1`](https://github.com/smoove-dev/smoove/commit/8e7bbc1268451777fc4223d5f8b88534ad748cec)]:
  - @smoove/core@0.3.6

## 0.3.5

### Patch Changes

- Updated dependencies [[`e3df493`](https://github.com/smoove-dev/smoove/commit/e3df49360b6c2746a24b89895a98939e8ce1a5e4)]:
  - @smoove/core@0.3.5

## 0.3.4

### Patch Changes

- [#21](https://github.com/smoove-dev/smoove/pull/21) [`f965fa3`](https://github.com/smoove-dev/smoove/commit/f965fa3ecb66d99a395eed79aab14f3c1f888420) Thanks [@shemi](https://github.com/shemi)! - `probeMedia(src)` reads a media file's container metadata (duration, video size, track shape) without decoding frames, in the browser and in Node. Await it at module top level and feed `meta.durationInFrames(fps)` into a timeline plan so real clip lengths drive the beat layout. Results are memoized per src.

- Updated dependencies [[`f965fa3`](https://github.com/smoove-dev/smoove/commit/f965fa3ecb66d99a395eed79aab14f3c1f888420)]:
  - @smoove/core@0.3.4

## 0.3.3

### Patch Changes

- Updated dependencies []:
  - @smoove/core@0.3.3

## 0.3.2

### Patch Changes

- [`e21d9ca`](https://github.com/smoove-dev/smoove/commit/e21d9ca2f2e94742bda897c855e8332a1b032804) Thanks [@shemi](https://github.com/shemi)! - `Video` gains the same `.measure()` as the core wrappers: stage-space bounds on demand, at any frame, without seeking or decoding the clip.

- Updated dependencies [[`e21d9ca`](https://github.com/smoove-dev/smoove/commit/e21d9ca2f2e94742bda897c855e8332a1b032804)]:
  - @smoove/core@0.3.2

## 0.3.1

### Patch Changes

- Updated dependencies [[`f94883e`](https://github.com/smoove-dev/smoove/commit/f94883ea196f7bc435f2f5ca7122aa54c40574f3)]:
  - @smoove/core@0.3.1

## 0.3.0

### Minor Changes

- [#15](https://github.com/smoove-dev/smoove/pull/15) [`02bb26c`](https://github.com/smoove-dev/smoove/commit/02bb26cb64d605f8f478b6d4221fa9f037d98063) Thanks [@shemi](https://github.com/shemi)! - Audio introspection: pass `introspect: true` (or `{ bands: N }`) to `Audio` and
  read the clip's real sound as frame-pure signals — `rmsAt(frame)` /
  `peakAt(frame, { holdFrames })` for loudness (with a `{ normalized: true }`
  option), `bandsAt(frame)` / `noveltyAt(frame)` for spectrum and onsets,
  `waveform(from, to, buckets)` for a static outline, and the raw table on the
  `audio.envelope` signal (exported as `AudioEnvelope`). Everything is decoded
  once before frame 0 in both preview and server renders, so audio-reactive
  visuals (meters, EQ bars, waveforms, beat-synced motion) scrub and render
  deterministically.

- [#15](https://github.com/smoove-dev/smoove/pull/15) [`02bb26c`](https://github.com/smoove-dev/smoove/commit/02bb26cb64d605f8f478b6d4221fa9f037d98063) Thanks [@shemi](https://github.com/shemi)! - Extract the `Audio` and `Video` nodes (and their `mediabunny` decoders) into a
  new `@smoove/media` package. `@smoove/core` no longer depends on `mediabunny`
  (~10 MB) and no longer exports `Audio`, `Video`, `AudioConfig`, `VideoConfig`,
  `BrowserAudioSource`, `MediabunnyAudioSource`, `BrowserVideoSource`, or
  `MediabunnyVideoSource`.

  **Migration:** import media authoring from `@smoove/media` and add it as a
  dependency:

  ```ts
  // before
  import { Audio, Video } from "@smoove/core";
  // after
  import { Audio, Video } from "@smoove/media";
  ```

  Importing `@smoove/media` (browser) auto-registers its sources. `isAudioNode` /
  `isVideoNode` remain exported from `@smoove/core`. `@smoove/renderer` is
  unchanged for correctly-importing apps.

### Patch Changes

- [#15](https://github.com/smoove-dev/smoove/pull/15) [`02bb26c`](https://github.com/smoove-dev/smoove/commit/02bb26cb64d605f8f478b6d4221fa9f037d98063) Thanks [@shemi](https://github.com/shemi)! - Escape hatches for advanced media work. `audio.source` and `video.source`
  return the node's live media source, and the default Mediabunny sources
  expose their `input` demuxer for direct mediabunny access (track metadata,
  extra sinks). The audio analysis utilities also ship as plain functions:
  `buildEnvelope(src, opts)` decodes any file into an `AudioEnvelope`, read
  with `envelopeRmsAt`, `envelopePeakAt`, `envelopeBandsAt`,
  `envelopeNoveltyAt`, and `envelopeWaveform`.
- Updated dependencies [[`02bb26c`](https://github.com/smoove-dev/smoove/commit/02bb26cb64d605f8f478b6d4221fa9f037d98063)]:
  - @smoove/core@0.3.0
