# @smoove/player

## 0.10.2

### Patch Changes

- Updated dependencies []:
  - @smoove/core@0.10.2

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

- [#139](https://github.com/smoove-dev/smoove/pull/139) [`f14c644`](https://github.com/smoove-dev/smoove/commit/f14c6444bedf9c66477fb08c86ee42e80ddad2fe) Thanks [@shemi](https://github.com/shemi)! - Text in `<smoove-player>` no longer changes with the page's CSS. In Chrome, `letter-spacing` or `word-spacing` on the page made text wider than smoove had measured, so highlights ended early, lines ran past their box, and centered text was off.

  `font-feature-settings`, `font-variation-settings`, and `font-variant` no longer reach the composition either. Neither does `direction`: text you draw yourself in a `sceneFunc` now starts left to right on a right-to-left page too, as it does in a render. Set `ctx.direction` there if you want the other way.

  Your own overlay, the controls, and the captions still follow the page.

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

- [#130](https://github.com/smoove-dev/smoove/pull/130) [`d742e75`](https://github.com/smoove-dev/smoove/commit/d742e7581500ee3dd6085bb4f8583b406fe67c70) Thanks [@shemi](https://github.com/shemi)! - Breaking: `frameupdate` and `fullscreenchange` no longer bubble or cross shadow roots. Listen for them on the player itself:

  ```ts
  player.addEventListener("frameupdate", (e) => draw(e.detail.frame));
  ```

  The player now sends one `fullscreenchange` when it enters or leaves fullscreen. It used to send dozens, and also sent them when something else on the page went fullscreen. Inside a shadow root, `isFullscreen()` is now right and the fullscreen button can leave fullscreen.

  The script-tag player leaves the page's own `window.Konva` alone. Its copy is at `window.SmooveKonva`, and it sets `window.Konva` only when the page has none. Compositions built with `?comp-url` now read `window.SmooveKonva` first, and still work with older players. A composition built with an older version has to be rebuilt only if it runs on a page with its own Konva.

  The player now has `role="group"`, unless you set a role, so screen readers announce its `aria-label`. A player with `aria-hidden="true"` is no longer a tab stop.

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

### Patch Changes

- Updated dependencies [[`eb6712b`](https://github.com/smoove-dev/smoove/commit/eb6712b70014ac9c70de9b13483aef04be16b5be), [`455ccb3`](https://github.com/smoove-dev/smoove/commit/455ccb3e1c5d10681f0e987b845f2c05d938763e), [`6037d66`](https://github.com/smoove-dev/smoove/commit/6037d665e5b9b71fe8a8a873a7f817b84ca9929f)]:
  - @smoove/core@0.9.0

## 0.8.0

### Patch Changes

- [#106](https://github.com/smoove-dev/smoove/pull/106) [`801f0c8`](https://github.com/smoove-dev/smoove/commit/801f0c83a9336da7bfc39c4456d847d977b58737) Thanks [@shemi](https://github.com/shemi)! - `<smoove-player>` keeps `imageSmoothingEnabled: false` on the scene that is showing when it mounts or is resized. Scaled images in that scene were drawn blurred. The snapshots and contact sheets that `smoove agent` takes from the studio had the same problem.

- Updated dependencies [[`43968c3`](https://github.com/smoove-dev/smoove/commit/43968c3bb445b8b439ec9237a780de959ec5d146), [`3263853`](https://github.com/smoove-dev/smoove/commit/32638536e2944c410db3a71c9996ac59abb551ea), [`afbe311`](https://github.com/smoove-dev/smoove/commit/afbe311635fbba0703f292edb24eb986675de529), [`8ece51d`](https://github.com/smoove-dev/smoove/commit/8ece51d4572f88e581f13a6ca47f9b7d5f3333fc), [`f700002`](https://github.com/smoove-dev/smoove/commit/f700002c48c410962f2cd7f76cca889affac7f9b), [`7eaded6`](https://github.com/smoove-dev/smoove/commit/7eaded6e804128f6510f0b6e518952e090980af8)]:
  - @smoove/core@0.8.0

## 0.7.0

### Patch Changes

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

- [#59](https://github.com/smoove-dev/smoove/pull/59) [`cc01582`](https://github.com/smoove-dev/smoove/commit/cc0158228a8d2e2693c7b19c9146721240425c07) Thanks [@shemi](https://github.com/shemi)! - `@smoove/core` bundles for the browser with no setup. A plain Vite app that imports it used to fail with `"createRequire" is not exported by "__vite-browser-external"`, or build and then throw on load in Vite 8, because the layout engine it depends on (flexily) imported `node:module`. If you stubbed `node:module` to get past that, you can delete the stub and write only this:

  ```ts
  import { Sequence } from "@smoove/core";
  ```

  flexily is now pinned to 0.8.1. Layouts don't move: later versions round text widths to whole pixels, which can break a label onto a second line.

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

- Updated dependencies [[`6aa4d05`](https://github.com/smoove-dev/smoove/commit/6aa4d053bf7ecd8f167e709259800e42b1fdbe5c), [`c5bb99c`](https://github.com/smoove-dev/smoove/commit/c5bb99ce9abc55596d08d657ab4667396d34e15c), [`bf5e04f`](https://github.com/smoove-dev/smoove/commit/bf5e04ffb1c27b9176cebd7557f5eb807aeffe2f)]:
  - @smoove/core@0.5.0

## 0.4.2

### Patch Changes

- Updated dependencies [[`5b2420d`](https://github.com/smoove-dev/smoove/commit/5b2420da72645d8c30c4bd90a2e9f9b93c151f44)]:
  - @smoove/core@0.4.2

## 0.4.1

### Patch Changes

- Updated dependencies [[`cc4cd88`](https://github.com/smoove-dev/smoove/commit/cc4cd88ee6416aaf6989a280fa9e509a2634644b), [`cc4cd88`](https://github.com/smoove-dev/smoove/commit/cc4cd88ee6416aaf6989a280fa9e509a2634644b), [`cc4cd88`](https://github.com/smoove-dev/smoove/commit/cc4cd88ee6416aaf6989a280fa9e509a2634644b), [`cc4cd88`](https://github.com/smoove-dev/smoove/commit/cc4cd88ee6416aaf6989a280fa9e509a2634644b)]:
  - @smoove/core@0.4.1

## 0.4.0

### Patch Changes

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

- Updated dependencies [[`f965fa3`](https://github.com/smoove-dev/smoove/commit/f965fa3ecb66d99a395eed79aab14f3c1f888420)]:
  - @smoove/core@0.3.4

## 0.3.3

### Patch Changes

- Updated dependencies []:
  - @smoove/core@0.3.3

## 0.3.2

### Patch Changes

- Updated dependencies [[`e21d9ca`](https://github.com/smoove-dev/smoove/commit/e21d9ca2f2e94742bda897c855e8332a1b032804)]:
  - @smoove/core@0.3.2

## 0.3.1

### Patch Changes

- Updated dependencies [[`f94883e`](https://github.com/smoove-dev/smoove/commit/f94883ea196f7bc435f2f5ca7122aa54c40574f3)]:
  - @smoove/core@0.3.1

## 0.3.0

### Patch Changes

- Updated dependencies [[`02bb26c`](https://github.com/smoove-dev/smoove/commit/02bb26cb64d605f8f478b6d4221fa9f037d98063)]:
  - @smoove/core@0.3.0

## 0.2.0

### Patch Changes

- Updated dependencies [[`194d6b2`](https://github.com/smoove-dev/smoove/commit/194d6b28bd7c6f804343038c4f91626766f8a912), [`1d08c62`](https://github.com/smoove-dev/smoove/commit/1d08c623b1efa3864257ccdbfcff8d9210246821), [`bce47d8`](https://github.com/smoove-dev/smoove/commit/bce47d880632b3c3149368f8416772c7b35c15c5), [`3139b13`](https://github.com/smoove-dev/smoove/commit/3139b13a10f650e625096e17b7dab07f28763010)]:
  - @smoove/core@0.2.0

## 0.1.8

### Patch Changes

- [#9](https://github.com/smoove-dev/smoove/pull/9) [`b4d6fdb`](https://github.com/smoove-dev/smoove/commit/b4d6fdb0f24d5775d9d26cc65d7ccfe5b8e66cbf) Thanks [@shemi](https://github.com/shemi)! - Auto-hiding controls, plus default-chrome polish.

  The control bar now fades out — cursor included — after three seconds of inactivity while playing, and comes back on pointer movement, a keypress, or a tap. It stays put whenever it should: while paused, while scrubbing, while hovered, or while a control holds keyboard focus. Set `always-show-controls` (or the `alwaysShowControls` property) to opt out and keep it pinned.

  Also in the default chrome: the progress fill is a solid green instead of a red-to-green gradient, the loop icon matches the studio's, and dragging the scrubber now works on touch instead of scrolling the page.

- Updated dependencies []:
  - @smoove/core@0.1.8

## 0.1.7

### Patch Changes

- Updated dependencies []:
  - @smoove/core@0.1.7
