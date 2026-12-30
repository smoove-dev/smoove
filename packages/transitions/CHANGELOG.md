# @smoove/transitions

## 0.10.2

### Patch Changes

- Updated dependencies []:
  - @smoove/core@0.10.2

## 0.10.1

### Patch Changes

- Updated dependencies [[`91b6baf`](https://github.com/smoove-dev/smoove/commit/91b6baf34dba3608db426069709d68d01a5f477e)]:
  - @smoove/core@0.10.1

## 0.10.0

### Patch Changes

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

- Updated dependencies [[`eb6712b`](https://github.com/smoove-dev/smoove/commit/eb6712b70014ac9c70de9b13483aef04be16b5be), [`455ccb3`](https://github.com/smoove-dev/smoove/commit/455ccb3e1c5d10681f0e987b845f2c05d938763e), [`6037d66`](https://github.com/smoove-dev/smoove/commit/6037d665e5b9b71fe8a8a873a7f817b84ca9929f)]:
  - @smoove/core@0.9.0

## 0.8.0

### Patch Changes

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

### Patch Changes

- Updated dependencies [[`36e7119`](https://github.com/smoove-dev/smoove/commit/36e71197a3f65390b1729fb654ffb454fccaea97), [`83a29c2`](https://github.com/smoove-dev/smoove/commit/83a29c24f3f5a8e42746a5b029c7162a5b6a55c9), [`0e9d2df`](https://github.com/smoove-dev/smoove/commit/0e9d2dfd6002c91855c689fb6b57d18e7c0783ca), [`11e72a9`](https://github.com/smoove-dev/smoove/commit/11e72a9313105fde7cc637f956c0626093d8abd6)]:
  - @smoove/core@0.7.0

## 0.6.0

### Patch Changes

- [#85](https://github.com/smoove-dev/smoove/pull/85) [`af347f7`](https://github.com/smoove-dev/smoove/commit/af347f71d2b86d38b278442288ca4b3e0c1ddd66) Thanks [@shemi](https://github.com/shemi)! - `Image` takes a `crossOrigin` option: `"anonymous"` (the default, as before), `"use-credentials"` or `null`. With `null`, an image shows even when its host sends no `Access-Control-Allow-Origin` header.

  ```ts
  new Image({
    width: 320,
    height: 200,
    src: "https://images.example.com/card.png",
    crossOrigin: null,
  });
  ```

  `null` taints the canvas, so the browser won't let the page read its pixels. Effects that need them are skipped with an error in the console, shader transitions fall back to `fade()`, and `toDataURL()` on a captured frame throws. A mark drawn in the studio still reaches your agent, with a placeholder picture, and `smoove agent check` warns with `layout/contrast-unchecked` about each text whose contrast it could not check. Playback keeps going, and effects on other nodes are not affected. Server rendering ignores the option.

  A custom image loader receives `{ crossOrigin }` as a second argument when the option is set. Loaders that take only `src` work unchanged.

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

- [#29](https://github.com/smoove-dev/smoove/pull/29) [`db1ff40`](https://github.com/smoove-dev/smoove/commit/db1ff40dde7e490867d1f344b78389c5ceec2326) Thanks [@shemi](https://github.com/shemi)! - Add `@smoove/effects` with `flameWrap`: fire wrapped around a node, with heat distortion, sparks, a molten rim, smoke and scorching. It wraps the node's rounded box by default (`radius` to match your corners) or its alpha edge with `shape: "silhouette"`, so a burning `Text` burns letter by letter. Nodes and Sequences gain an `effects` chain (`card.effects([flameWrap()])`), and effects read the frame clock, so a burn scrubs and renders the same in the browser and on the server.

  The WebGL bridge moves from `@smoove/transitions` into `@smoove/core` so both transitions and effects share one compositor. Everything is re-exported from `@smoove/transitions`, so existing imports keep working.

- Updated dependencies [[`7afbe52`](https://github.com/smoove-dev/smoove/commit/7afbe528fb59a5615c8c8dc522c290d5c54d70af), [`db1ff40`](https://github.com/smoove-dev/smoove/commit/db1ff40dde7e490867d1f344b78389c5ceec2326), [`7afbe52`](https://github.com/smoove-dev/smoove/commit/7afbe528fb59a5615c8c8dc522c290d5c54d70af), [`7afbe52`](https://github.com/smoove-dev/smoove/commit/7afbe528fb59a5615c8c8dc522c290d5c54d70af)]:
  - @smoove/core@0.4.0

## 0.3.6

### Patch Changes

- [`5c49115`](https://github.com/smoove-dev/smoove/commit/5c49115e0c64c11779f7702adce321764aac50ea) Thanks [@shemi](https://github.com/shemi)! - Fix a scene inheriting its own exit transition on the next pass over the
  timeline. A presentation only sets the state it animates, and nothing put that
  state back when the scene left range, so after a loop (or a scrub backwards) a
  scene re-entered still carrying the transform its outgoing transition left
  behind. Any incoming presentation that didn't happen to own the same property
  kept it for the whole overlap — with `none()`, which owns nothing, the scene
  played its entire hand-off translated off-screen and snapped into place the
  frame the overlap ended. Each transitioning scene now resets its layer before
  the presentation applies, so what a frame looks like depends only on that frame.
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

- [`15a1d0d`](https://github.com/smoove-dev/smoove/commit/15a1d0deae232c1f03712c4a3d1be98e5191da87) Thanks [@shemi](https://github.com/shemi)! - Fix scene bleed-through during Tier B (GL) transitions. The two scene layers a shader transition blends were still painting at full opacity beneath the overlay, so wherever the composited overlay wasn't fully opaque (e.g. a scene that reads over a shared base layer) the raw layers showed through — the incoming scene appeared from the transition's first frame and the outgoing scene lingered on its last. The overlay now hides both scene layers for the duration of the overlap so only the blended result paints, over the same backdrop each scene composites over normally. The incoming scene is drawn synchronously on the frame it is revealed so live preview doesn't flash a stale frame after the transition ends.

- Updated dependencies []:
  - @smoove/core@0.3.3

## 0.3.2

### Patch Changes

- Updated dependencies [[`e21d9ca`](https://github.com/smoove-dev/smoove/commit/e21d9ca2f2e94742bda897c855e8332a1b032804)]:
  - @smoove/core@0.3.2

## 0.3.1

### Patch Changes

- [#17](https://github.com/smoove-dev/smoove/pull/17) [`f94883e`](https://github.com/smoove-dev/smoove/commit/f94883ea196f7bc435f2f5ca7122aa54c40574f3) Thanks [@shemi](https://github.com/shemi)! - Timeline markers: name a scene in a `Series` or `TransitionSeries` and anchor anything to it. `series.marker("code")` returns a lazily-resolving handle with `start`, `end`, and `settled` points (each offsettable via `.add(n)`); `from:` accepts a marker anywhere a frame number worked, `Sequence` gains a marker-aware `until:`, and standalone sequences hand out their own via `sequence.marker()`. Retime a beat and every cue anchored to it moves in lockstep.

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

- Updated dependencies []:
  - @smoove/core@0.1.8

## 0.1.7

### Patch Changes

- Updated dependencies []:
  - @smoove/core@0.1.7
