# @smoove/lottie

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

- [#28](https://github.com/smoove-dev/smoove/pull/28) [`497ca93`](https://github.com/smoove-dev/smoove/commit/497ca93bd479970a2ecd8a61abe3f2fcde4e0418) Thanks [@shemi](https://github.com/shemi)! - New package: `@smoove/lottie`, for playing Lottie animations on the smoove
  timeline.

  A Lottie file carries its own frame rate. The `Lottie` node maps your
  composition's frames onto it, including the positions between the animation's
  own frames, so a 24 fps animation runs on a 30 fps timeline without stuttering
  and without anything needing to match.

  ```ts
  import { Lottie } from "@smoove/lottie";

  main.add(
    new Lottie({ src: "/spinner.json", width: 240, height: 240, loop: true }),
  );
  ```

  `speed`, `loop`, `segment`, `marker`, `trimBefore` and `trimAfter` control what
  plays and when. Sizing, `objectFit`, `objectPosition` and `cornerRadius` are
  spelled the way `Image` and `Video` spell them, and the node lays out inside a
  `Flex` like any other child.

  Drawing goes through a WebAssembly rasterizer, the same one in the browser and
  in a headless render. The browser fetches it from a CDN unless you point
  `setLottieWasmUrl` at your own copy; Node reads it from disk and needs no
  network.

- Updated dependencies [[`8e7bbc1`](https://github.com/smoove-dev/smoove/commit/8e7bbc1268451777fc4223d5f8b88534ad748cec)]:
  - @smoove/core@0.3.6
