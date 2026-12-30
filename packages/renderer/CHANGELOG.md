# @smoove/renderer

## 0.10.2

### Patch Changes

- Updated dependencies []:
  - @smoove/core@0.10.2
  - @smoove/transitions@0.10.2

## 0.10.1

### Patch Changes

- Updated dependencies [[`91b6baf`](https://github.com/smoove-dev/smoove/commit/91b6baf34dba3608db426069709d68d01a5f477e)]:
  - @smoove/core@0.10.1
  - @smoove/transitions@0.10.1

## 0.10.0

### Patch Changes

- Updated dependencies [[`8ed105b`](https://github.com/smoove-dev/smoove/commit/8ed105b32fb76055a7b0d61e8c4771bed02008ea), [`d5c0360`](https://github.com/smoove-dev/smoove/commit/d5c0360d3eba5393550c03aa6481b4e7e9a4965f)]:
  - @smoove/core@0.10.0
  - @smoove/transitions@0.10.0

## 0.9.1

### Patch Changes

- [#121](https://github.com/smoove-dev/smoove/pull/121) [`6ae2175`](https://github.com/smoove-dev/smoove/commit/6ae217535a8d0999e58da426a56c6bfcd960f5b6) Thanks [@shemi](https://github.com/shemi)! - Aborting a render now also stops the video decoding it started. Before, every aborted seek kept decoding dozens of frames that nobody needed, so a server that aborted many renders in a row got slower and used more and more memory. The same goes for a video that is destroyed in the middle of a seek.

- Updated dependencies [[`49c661d`](https://github.com/smoove-dev/smoove/commit/49c661d00310c383dc1e35ab896ef2e80169f379)]:
  - @smoove/core@0.9.1
  - @smoove/transitions@0.9.1

## 0.9.0

### Patch Changes

- [#116](https://github.com/smoove-dev/smoove/pull/116) [`999e1ea`](https://github.com/smoove-dev/smoove/commit/999e1ea3980509feddba4b1ad10dd58a457dacfe) Thanks [@shemi](https://github.com/shemi)! - A video or sound that is destroyed, or whose render is aborted, while its local file is still opening now closes that file. This includes the loudness analysis of an `Audio` with `introspect`. Before, the file stayed open, so a render server that runs for a long time could run out of file handles.

- [#117](https://github.com/smoove-dev/smoove/pull/117) [`455ccb3`](https://github.com/smoove-dev/smoove/commit/455ccb3e1c5d10681f0e987b845f2c05d938763e) Thanks [@shemi](https://github.com/shemi)! - Aborting a render no longer breaks other renders of the same composition that show a video. They used to fail with "render aborted" too. Now the video requests stay open until the last of those renders ends. A render that starts right after the abort works as well.

  A render also no longer waits for the videos and images of another render that was aborted, unless it shows them itself.

  A `renderFrames` generator that you started and then dropped no longer keeps its composition in memory through the `signal` you passed. It stops counting as a running render once it is garbage collected.

- Updated dependencies [[`eb6712b`](https://github.com/smoove-dev/smoove/commit/eb6712b70014ac9c70de9b13483aef04be16b5be), [`455ccb3`](https://github.com/smoove-dev/smoove/commit/455ccb3e1c5d10681f0e987b845f2c05d938763e), [`6037d66`](https://github.com/smoove-dev/smoove/commit/6037d665e5b9b71fe8a8a873a7f817b84ca9929f)]:
  - @smoove/core@0.9.0
  - @smoove/transitions@0.9.0

## 0.8.0

### Minor Changes

- [#107](https://github.com/smoove-dev/smoove/pull/107) [`6c33a82`](https://github.com/smoove-dev/smoove/commit/6c33a82debc79eb64eab4d269033f71b2970b085) Thanks [@shemi](https://github.com/shemi)! - `renderComposition`, `renderFrames` and `renderToStream` now check `range` before the first frame. A range that runs backwards used to report success and replace the file at `output` with an empty video. Now it throws an error that says what is wrong, and the old file stays as it was.

  **Breaking:** both ends of `range` must be whole numbers from 0 to `durationInFrames - 1`. A range that went past either end used to repeat the first or last frame, and a fractional one gave a wrong frame count. Both throw now. If you passed `durationInFrames` as `to`, pass `durationInFrames - 1`.

  The studio's render dialog keeps a loop region inside the composition, so marking "out" on the last frame still renders.

### Patch Changes

- [#114](https://github.com/smoove-dev/smoove/pull/114) [`afbe311`](https://github.com/smoove-dev/smoove/commit/afbe311635fbba0703f292edb24eb986675de529) Thanks [@shemi](https://github.com/shemi)! - An image server that accepts a request and then goes silent no longer holds a server render. The request now fails after 30 seconds without any data. As before, an image that fails to load is logged and left out of the frame. A slow server that keeps sending still works.

  Aborting a render now ends its open image requests too. When you render the same composition again, those images are loaded again. If another render of the same composition is still running, its images stay. Destroying an image ends its request as well.

  When a server answers a video, sound or image request with an error, the message now shows only the status code, without the text the server sent with it.

  In a server render, a custom image `loader` now receives a `signal` in its second argument, so it can end its own request when the render is aborted.

- [#112](https://github.com/smoove-dev/smoove/pull/112) [`fd56442`](https://github.com/smoove-dev/smoove/commit/fd5644234da6ed7e32d1f038c551e974013a7e7f) Thanks [@shemi](https://github.com/shemi)! - A media server that accepts a request and then goes silent no longer holds a render for many minutes. A request now fails after 30 seconds without any data, and after four failed requests in a row the render fails with an error that names the file. A slow server that keeps sending still works.

  Aborting a render now takes effect at once, also while a frame waits for its media, and it ends the running video and audio requests. In the studio, canceling a render lets the next one in the queue start.

  `renderStill` takes a `signal` too.

- Updated dependencies [[`43968c3`](https://github.com/smoove-dev/smoove/commit/43968c3bb445b8b439ec9237a780de959ec5d146), [`3263853`](https://github.com/smoove-dev/smoove/commit/32638536e2944c410db3a71c9996ac59abb551ea), [`afbe311`](https://github.com/smoove-dev/smoove/commit/afbe311635fbba0703f292edb24eb986675de529), [`8ece51d`](https://github.com/smoove-dev/smoove/commit/8ece51d4572f88e581f13a6ca47f9b7d5f3333fc), [`f700002`](https://github.com/smoove-dev/smoove/commit/f700002c48c410962f2cd7f76cca889affac7f9b), [`7eaded6`](https://github.com/smoove-dev/smoove/commit/7eaded6e804128f6510f0b6e518952e090980af8)]:
  - @smoove/core@0.8.0
  - @smoove/transitions@0.8.0

## 0.7.0

### Minor Changes

- [#94](https://github.com/smoove-dev/smoove/pull/94) [`36e7119`](https://github.com/smoove-dev/smoove/commit/36e71197a3f65390b1729fb654ffb454fccaea97) Thanks [@shemi](https://github.com/shemi)! - `renderFrames` and `renderStill` no longer need the video encoder. `@smoove/renderer` now installs and renders frames on Node 20 and on Alpine, where `node-av` has no build. The encoder loads the first time you write a video, decode a `Video`, or analyze compressed audio. If it can't load, the error says what is missing.

  `@mediabunny/server`, which brings `node-av`, is now an optional dependency. Package managers install it by default, so nothing changes unless you leave optional dependencies out.

  `@smoove/cli` treats the encoder the same way, so it also installs on Node 20. Its image and file info commands work there. Mapping the audio of a WAV file works there too. The commands that decode video or compressed audio give an error that says what is missing.

  **Breaking:** `setupServerRendering()` and `@smoove/renderer/register` no longer make Mediabunny ready for your own code. If you decode or encode with Mediabunny directly in Node, await `registerServerMedia()` first. It now returns a promise. A custom video source that uses Mediabunny should await it in its `load()`.

  ```ts
  import { registerServerMedia } from "@smoove/renderer";

  await registerServerMedia();
  ```

  A frame that shows a `Video` that fails to load now throws, also with a custom source or when you call `comp.renderFrame()` yourself. Before, the render waited forever. Frames without the video still render afterwards.

- [#97](https://github.com/smoove-dev/smoove/pull/97) [`83a29c2`](https://github.com/smoove-dev/smoove/commit/83a29c24f3f5a8e42746a5b029c7162a5b6a55c9) Thanks [@shemi](https://github.com/shemi)! - A server render no longer retries forever when a `Video` or `Audio` is on a server that can't be reached. After four failed requests in a row that bring no data, the frame or the export throws an error that names the file. A connection that drops now and then is fine as long as data keeps coming. A file the server refuses, such as a 404, fails on the first request. A server that accepts the connection and then never answers can still hold a render for a long time.

  This also covers a server that goes away in the middle of a render. Once the server is back, the same composition renders again. A video that failed to load is loaded again on the next frame that shows it.

  **Breaking:** in a server render, a `Video` whose seek fails now fails the frame. Before, the error was only logged and the frame kept an older picture. This includes custom video sources: when `seek()` rejects, `renderFrame()` rejects with the same error. An export that used to finish with wrong frames can throw now. To keep the old behavior in a custom source, catch the error in its `seek()` and resolve.

  Errors about a file on a server leave out the password and the query string of its URL.

  An `Audio` with `introspect` on is not covered yet: analyzing its file still retries without a limit.

### Patch Changes

- [#98](https://github.com/smoove-dev/smoove/pull/98) [`cf90867`](https://github.com/smoove-dev/smoove/commit/cf908679f2221954796b606138df9d7784bd8c8b) Thanks [@shemi](https://github.com/shemi)! - `renderComposition` no longer empties an existing file when the export fails or is aborted. It writes to a hidden temporary file in the same folder and moves it to `output` once the video is complete, so the disk needs room for both. If the folder isn't writable, it writes straight into the existing file, as before, and a failure while writing can still damage that file.

  A disk that fills up during an export now gives an error. On Linux it could leave a cut-off video and report success.

  Aborting after the last frame now rejects too, as long as the video isn't finished yet. This also applies to `renderToStream`, where the reader gets an error. Before, the render finished as if nothing had happened.

  An `output` that is a folder, a pipe or a name that is too long is now rejected before the first frame.

- [#99](https://github.com/smoove-dev/smoove/pull/99) [`0e9d2df`](https://github.com/smoove-dev/smoove/commit/0e9d2dfd6002c91855c689fb6b57d18e7c0783ca) Thanks [@shemi](https://github.com/shemi)! - Changing the `weight`, `style`, `stretch`, `unicodeRange` or `family` of a `FontFace` that is already loaded lays out the text again. Since 0.7.0 the old layout stayed.

  A font loader set with `setDefaultFontLoader` may return nothing. `font.load()` threw an error before.

  `renderComposition` no longer locks out the group of an existing file when you aren't in that group and it has other permissions than everyone else, such as with mode 640. The finished video is then copied into the file instead of replacing it. If the process is killed during the copy, or if the copy fails and the file can't be replaced either, the file is left incomplete. The whole video is then in the hidden `.smoove-<id>.tmp` file next to it.

  When a finished video can't be put in place, the error only says that the old file may be damaged if it was opened.

  Errors about a video or sound that can't be read no longer show passwords and query strings from addresses that don't start with `http`, such as `rtsp://` or `//host/clip.mp4`. The log line for an `Audio` with `introspect` on still shows the whole address. For a URL that isn't valid, the error now says which one it is.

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
  - @smoove/transitions@0.7.0

## 0.6.0

### Patch Changes

- Updated dependencies [[`7bad6fc`](https://github.com/smoove-dev/smoove/commit/7bad6fcb102eecb8e5b90282fa97ce0124199710), [`7bad6fc`](https://github.com/smoove-dev/smoove/commit/7bad6fcb102eecb8e5b90282fa97ce0124199710), [`af347f7`](https://github.com/smoove-dev/smoove/commit/af347f71d2b86d38b278442288ca4b3e0c1ddd66), [`b3b956a`](https://github.com/smoove-dev/smoove/commit/b3b956ab6f9f68d27e6492a5f02b9613d054df5c), [`69295fd`](https://github.com/smoove-dev/smoove/commit/69295fdf567d2f652b0ca991e318d5edfc5acd3e), [`5243b8d`](https://github.com/smoove-dev/smoove/commit/5243b8d1a5262e92acd7b77e59365ea0d31c6029), [`7bad6fc`](https://github.com/smoove-dev/smoove/commit/7bad6fcb102eecb8e5b90282fa97ce0124199710)]:
  - @smoove/core@0.6.0
  - @smoove/transitions@0.6.0

## 0.5.6

### Patch Changes

- [#77](https://github.com/smoove-dev/smoove/pull/77) [`cbb33eb`](https://github.com/smoove-dev/smoove/commit/cbb33eb5da2c3068cf906ac1c5de49b82cfd0262) Thanks [@shemi](https://github.com/shemi)! - MP4 export works in slim Linux containers with no GPU, on arm64 and x64. It used to stop with `Encoder 'h264_rkmpp' cannot be used for quantizer-based encoding` on arm64, and crash the process on x64.

  The renderer no longer looks for a GPU unless you ask it to, and H.264 is encoded with libx264. This applies on every machine, so a Mac that used to encode with its GPU now uses the CPU. To go back, turn hardware on in the first setup call:

  ```ts
  import { setupServerRendering } from "@smoove/renderer";

  setupServerRendering({ hardwareAcceleration: true });
  ```

  With a quality preset, current Mediabunny versions only encode on NVIDIA GPUs. For any other GPU, also pass a number as `quality.videoBitrate`.

  Make the setup call in place of `import "@smoove/renderer/register"`, which sets up with the defaults.

- Updated dependencies [[`104ba9e`](https://github.com/smoove-dev/smoove/commit/104ba9ec058277ab1cd89ae25483b92d92dd9cb4), [`cd6be85`](https://github.com/smoove-dev/smoove/commit/cd6be8544f1b0286a39803b43704bfed9e7cd437)]:
  - @smoove/core@0.5.6
  - @smoove/transitions@0.5.6

## 0.5.5

### Patch Changes

- Updated dependencies [[`a21b0fc`](https://github.com/smoove-dev/smoove/commit/a21b0fc6a2a6647521b26a674f784c520d0aa31c)]:
  - @smoove/core@0.5.5
  - @smoove/transitions@0.5.5

## 0.5.4

### Patch Changes

- Updated dependencies [[`cc01582`](https://github.com/smoove-dev/smoove/commit/cc0158228a8d2e2693c7b19c9146721240425c07)]:
  - @smoove/core@0.5.4
  - @smoove/transitions@0.5.4

## 0.5.3

### Patch Changes

- Updated dependencies [[`54a320b`](https://github.com/smoove-dev/smoove/commit/54a320b2552e1eaa00b622647c70c895d926dec7)]:
  - @smoove/core@0.5.3
  - @smoove/transitions@0.5.3

## 0.5.2

### Patch Changes

- [#52](https://github.com/smoove-dev/smoove/pull/52) [`9ebd2b3`](https://github.com/smoove-dev/smoove/commit/9ebd2b3a0f3b574d177682fc9d5adfc08d695148) Thanks [@shemi](https://github.com/shemi)! - Server renders and composition tests no longer run out of memory on compositions with video.

  skia-canvas records every draw and replays the whole recording on each pixel read, and `clearRect` only adds to that recording. The Node video source, every Sequence layer and `captureCanvas()` cleared that way each frame, so they kept every frame they ever drew. A one-minute 1080p `Video` grew a `smoove test` run past 6 GB within a minute, and rendering it slowed from 16 fps to 8 fps before running out of memory. These canvases now `reset()` instead, which drops the recording. The same composition now renders all 1,817 frames at about 62 fps with memory flat under 1 GB.

- Updated dependencies [[`9ebd2b3`](https://github.com/smoove-dev/smoove/commit/9ebd2b3a0f3b574d177682fc9d5adfc08d695148)]:
  - @smoove/core@0.5.2
  - @smoove/transitions@0.5.2

## 0.5.1

### Patch Changes

- Updated dependencies [[`2c0d29e`](https://github.com/smoove-dev/smoove/commit/2c0d29e6e7a6772993a923bdf5588144671d6c75)]:
  - @smoove/core@0.5.1
  - @smoove/transitions@0.5.1

## 0.5.0

### Patch Changes

- Updated dependencies [[`6aa4d05`](https://github.com/smoove-dev/smoove/commit/6aa4d053bf7ecd8f167e709259800e42b1fdbe5c), [`c5bb99c`](https://github.com/smoove-dev/smoove/commit/c5bb99ce9abc55596d08d657ab4667396d34e15c), [`bf5e04f`](https://github.com/smoove-dev/smoove/commit/bf5e04ffb1c27b9176cebd7557f5eb807aeffe2f)]:
  - @smoove/core@0.5.0
  - @smoove/transitions@0.5.0

## 0.4.2

### Patch Changes

- Updated dependencies [[`5b2420d`](https://github.com/smoove-dev/smoove/commit/5b2420da72645d8c30c4bd90a2e9f9b93c151f44)]:
  - @smoove/core@0.4.2
  - @smoove/transitions@0.4.2

## 0.4.1

### Patch Changes

- Updated dependencies [[`cc4cd88`](https://github.com/smoove-dev/smoove/commit/cc4cd88ee6416aaf6989a280fa9e509a2634644b), [`cc4cd88`](https://github.com/smoove-dev/smoove/commit/cc4cd88ee6416aaf6989a280fa9e509a2634644b), [`cc4cd88`](https://github.com/smoove-dev/smoove/commit/cc4cd88ee6416aaf6989a280fa9e509a2634644b), [`cc4cd88`](https://github.com/smoove-dev/smoove/commit/cc4cd88ee6416aaf6989a280fa9e509a2634644b)]:
  - @smoove/core@0.4.1
  - @smoove/transitions@0.4.1

## 0.4.0

### Patch Changes

- [#29](https://github.com/smoove-dev/smoove/pull/29) [`db1ff40`](https://github.com/smoove-dev/smoove/commit/db1ff40dde7e490867d1f344b78389c5ceec2326) Thanks [@shemi](https://github.com/shemi)! - Add `@smoove/effects` with `flameWrap`: fire wrapped around a node, with heat distortion, sparks, a molten rim, smoke and scorching. It wraps the node's rounded box by default (`radius` to match your corners) or its alpha edge with `shape: "silhouette"`, so a burning `Text` burns letter by letter. Nodes and Sequences gain an `effects` chain (`card.effects([flameWrap()])`), and effects read the frame clock, so a burn scrubs and renders the same in the browser and on the server.

  The WebGL bridge moves from `@smoove/transitions` into `@smoove/core` so both transitions and effects share one compositor. Everything is re-exported from `@smoove/transitions`, so existing imports keep working.

- [#31](https://github.com/smoove-dev/smoove/pull/31) [`6b058bb`](https://github.com/smoove-dev/smoove/commit/6b058bb533d9dfae7d1b17d8b63b17a043518d5f) Thanks [@shemi](https://github.com/shemi)! - Fix server renders getting slower the longer they run, on compositions that use shader effects or shader transitions. The canvas that carries a GL frame back into skia was never truncated, so each readback appended to a drawing record that the next pixel read replayed from the start. Cost grew with frame count, and a long export could crawl to a halt well before it finished.

  Per-frame cost now holds flat for the length of a render. On a 400 frame shader-effect composition at 1280x720, the last twenty frames used to cost eight times what the first twenty did, with memory climbing past 1.7 GB. Both stay steady.

- Updated dependencies [[`7afbe52`](https://github.com/smoove-dev/smoove/commit/7afbe528fb59a5615c8c8dc522c290d5c54d70af), [`db1ff40`](https://github.com/smoove-dev/smoove/commit/db1ff40dde7e490867d1f344b78389c5ceec2326), [`7afbe52`](https://github.com/smoove-dev/smoove/commit/7afbe528fb59a5615c8c8dc522c290d5c54d70af), [`7afbe52`](https://github.com/smoove-dev/smoove/commit/7afbe528fb59a5615c8c8dc522c290d5c54d70af)]:
  - @smoove/core@0.4.0
  - @smoove/transitions@0.4.0

## 0.3.6

### Patch Changes

- Updated dependencies [[`8e7bbc1`](https://github.com/smoove-dev/smoove/commit/8e7bbc1268451777fc4223d5f8b88534ad748cec), [`5c49115`](https://github.com/smoove-dev/smoove/commit/5c49115e0c64c11779f7702adce321764aac50ea)]:
  - @smoove/core@0.3.6
  - @smoove/transitions@0.3.6

## 0.3.5

### Patch Changes

- Updated dependencies [[`e3df493`](https://github.com/smoove-dev/smoove/commit/e3df49360b6c2746a24b89895a98939e8ce1a5e4)]:
  - @smoove/core@0.3.5
  - @smoove/transitions@0.3.5

## 0.3.4

### Patch Changes

- Updated dependencies [[`f965fa3`](https://github.com/smoove-dev/smoove/commit/f965fa3ecb66d99a395eed79aab14f3c1f888420)]:
  - @smoove/core@0.3.4
  - @smoove/transitions@0.3.4

## 0.3.3

### Patch Changes

- Updated dependencies [[`15a1d0d`](https://github.com/smoove-dev/smoove/commit/15a1d0deae232c1f03712c4a3d1be98e5191da87)]:
  - @smoove/transitions@0.3.3
  - @smoove/core@0.3.3

## 0.3.2

### Patch Changes

- Updated dependencies [[`e21d9ca`](https://github.com/smoove-dev/smoove/commit/e21d9ca2f2e94742bda897c855e8332a1b032804)]:
  - @smoove/core@0.3.2
  - @smoove/transitions@0.3.2

## 0.3.1

### Patch Changes

- Updated dependencies [[`f94883e`](https://github.com/smoove-dev/smoove/commit/f94883ea196f7bc435f2f5ca7122aa54c40574f3)]:
  - @smoove/core@0.3.1
  - @smoove/transitions@0.3.1

## 0.3.0

### Patch Changes

- Updated dependencies [[`02bb26c`](https://github.com/smoove-dev/smoove/commit/02bb26cb64d605f8f478b6d4221fa9f037d98063)]:
  - @smoove/core@0.3.0
  - @smoove/transitions@0.3.0

## 0.2.0

### Patch Changes

- Updated dependencies [[`194d6b2`](https://github.com/smoove-dev/smoove/commit/194d6b28bd7c6f804343038c4f91626766f8a912), [`1d08c62`](https://github.com/smoove-dev/smoove/commit/1d08c623b1efa3864257ccdbfcff8d9210246821), [`bce47d8`](https://github.com/smoove-dev/smoove/commit/bce47d880632b3c3149368f8416772c7b35c15c5), [`3139b13`](https://github.com/smoove-dev/smoove/commit/3139b13a10f650e625096e17b7dab07f28763010)]:
  - @smoove/core@0.2.0
  - @smoove/transitions@0.2.0

## 0.1.8

### Patch Changes

- Updated dependencies []:
  - @smoove/core@0.1.8
  - @smoove/transitions@0.1.8

## 0.1.7

### Patch Changes

- Updated dependencies []:
  - @smoove/core@0.1.7
  - @smoove/transitions@0.1.7
