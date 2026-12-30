# @smoove/effects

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

### Patch Changes

- Updated dependencies [[`eb6712b`](https://github.com/smoove-dev/smoove/commit/eb6712b70014ac9c70de9b13483aef04be16b5be), [`455ccb3`](https://github.com/smoove-dev/smoove/commit/455ccb3e1c5d10681f0e987b845f2c05d938763e), [`6037d66`](https://github.com/smoove-dev/smoove/commit/6037d665e5b9b71fe8a8a873a7f817b84ca9929f)]:
  - @smoove/core@0.9.0

## 0.8.0

### Patch Changes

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

- [#29](https://github.com/smoove-dev/smoove/pull/29) [`db1ff40`](https://github.com/smoove-dev/smoove/commit/db1ff40dde7e490867d1f344b78389c5ceec2326) Thanks [@shemi](https://github.com/shemi)! - Add `chromaKey` to `@smoove/effects`: green-screen keying, so one colour becomes transparency and the scene behind the clip shows through. `clip.effects([chromaKey({ color: "[#249530](https://github.com/smoove-dev/smoove/issues/249530)" })])`, sampling that hex off a frame of your own footage rather than guessing at `#00ff00`. What survives is despilled at unchanged brightness, and `choke` trims the half-green rim compression leaves around a subject.

  The matte ignores brightness, so a shadow across the screen keys like the lit part of it, and its distance is measured against the key colour's own distance from grey, so a `similarity` that worked on a bright screen still works on a dull one and a white shirt in front of it survives either way. `strength` crossfades the whole key, so animating it from 0 dissolves the background away. The key reads pixels and no clock, so it scrubs and renders the same in the browser and on the server.

- [#29](https://github.com/smoove-dev/smoove/pull/29) [`db1ff40`](https://github.com/smoove-dev/smoove/commit/db1ff40dde7e490867d1f344b78389c5ceec2326) Thanks [@shemi](https://github.com/shemi)! - Add `blur` to `@smoove/effects`, with two kernels behind one factory. `node.effects([blur({ radius: 24 })])` is the default `gaussian` type: a single canvas filter, which Skia implements natively and browsers run on the GPU, and which never reads pixels back. `blur({ type: "lens", radius: 32, bloom: 0.7, blades: 6 })` is what a camera does instead. A Gaussian kernel falls off toward its edge, so a bright highlight dims as it spreads and the picture reads as frosted glass. A lens defocuses through a flat aperture, so the highlight keeps its brightness and grows into a bokeh ball. `bloom` sets how hard those highlights hold up, and `blades` gives the defocus the shape of an iris.

  `radius` means the same amount of blur under either type, so switching `type` changes the character of a shot and not its strength, and a focus pull is `focus.radius = interpolate(frame, [0, 24], [40, 0])` in a frame callback. At `radius: 0` the effect switches off and the node draws through the normal path. `gaussian` runs anywhere a canvas does; `lens` needs WebGL, which the browser player and the server renderer both provide. Neither reads a clock, so both scrub and render the same.

- [#29](https://github.com/smoove-dev/smoove/pull/29) [`db1ff40`](https://github.com/smoove-dev/smoove/commit/db1ff40dde7e490867d1f344b78389c5ceec2326) Thanks [@shemi](https://github.com/shemi)! - Add `droplets` to `@smoove/effects`: rain running down a pane of glass in front of a node. Drops swell, let go and slide, leaving wet trails through the fog, with a fine drizzle between them and everything behind bending through the water. `node.effects([droplets({ intensity: 1, blur: 4 })])`, then animate `intensity` for a squall that arrives and passes.

  The glass is the node's own box and every pixel is gated on the node's alpha, so the effect asks for no padding and never paints outside what the node already covered. Lengths are in CSS px, so a 2x render matches its 1x preview, and the rain reads only from the frame clock, so it scrubs and renders the same in the browser and on the server.

- Updated dependencies [[`7afbe52`](https://github.com/smoove-dev/smoove/commit/7afbe528fb59a5615c8c8dc522c290d5c54d70af), [`db1ff40`](https://github.com/smoove-dev/smoove/commit/db1ff40dde7e490867d1f344b78389c5ceec2326), [`7afbe52`](https://github.com/smoove-dev/smoove/commit/7afbe528fb59a5615c8c8dc522c290d5c54d70af), [`7afbe52`](https://github.com/smoove-dev/smoove/commit/7afbe528fb59a5615c8c8dc522c290d5c54d70af)]:
  - @smoove/core@0.4.0
