# @smoove/core

## 0.10.2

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

- [#132](https://github.com/smoove-dev/smoove/pull/132) [`d5c0360`](https://github.com/smoove-dev/smoove/commit/d5c0360d3eba5393550c03aa6481b4e7e9a4965f) Thanks [@shemi](https://github.com/shemi)! - A `Text` with a `typewriter` no longer cuts off the bottoms of letters such as "g", "j" and "y". Once the typing ends, the text looks the same as one without a `typewriter`. While it types, letters are drawn at their full height, also with a small `lineHeight`, and nothing of the lines still to come shows.

  With `durationInFrames` and `fade`, a word or letter now fades in from nothing on the frame where it appears. Before, its fade had already been running for a while, so it popped in partly visible. Words and letters still appear on the same frames as before.

## 0.9.1

### Patch Changes

- [#122](https://github.com/smoove-dev/smoove/pull/122) [`49c661d`](https://github.com/smoove-dev/smoove/commit/49c661d00310c383dc1e35ab896ef2e80169f379) Thanks [@shemi](https://github.com/shemi)! - A shape without a width and height in a `Flex` or `Block` no longer changes size or position when it is laid out again. Layout wrote the size it computed onto the shape, for example onto a circle's `radius`, and the next layout took that as the shape's own size. A frame could then look different when you played to it and when you jumped to it.

  `Arc` and `RegularPolygon` were hit hardest: they were drawn too small, and shrank further each time they were laid out. They now keep exactly the radius you gave them unless the layout resizes them, also while an `Arc`'s `angle` is animated. One that grows gets a radius of at most half its box, or its own radius if that is larger.

  A column now makes room in its first layout for a round shape it grows or shrinks, at the width the shape is drawn at. Before, that took a second layout.

  `width()` and `height()` of an `Arc` or `RegularPolygon` without a set size return twice its radius, which can be more than the space it takes in the layout. Use `measure()` for the bounds it is drawn in.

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

- [#118](https://github.com/smoove-dev/smoove/pull/118) [`eb6712b`](https://github.com/smoove-dev/smoove/commit/eb6712b70014ac9c70de9b13483aef04be16b5be) Thanks [@shemi](https://github.com/shemi)! - In a server render, the first frame that shows an `Image` without a size is laid out with the size of the loaded image. Before, a neighbour in the same `Flex` or `Block` could be drawn on top of it in that frame. Text in a `Font` that is still loading is laid out again too.

- [#117](https://github.com/smoove-dev/smoove/pull/117) [`455ccb3`](https://github.com/smoove-dev/smoove/commit/455ccb3e1c5d10681f0e987b845f2c05d938763e) Thanks [@shemi](https://github.com/shemi)! - Aborting a render no longer breaks other renders of the same composition that show a video. They used to fail with "render aborted" too. Now the video requests stay open until the last of those renders ends. A render that starts right after the abort works as well.

  A render also no longer waits for the videos and images of another render that was aborted, unless it shows them itself.

  A `renderFrames` generator that you started and then dropped no longer keeps its composition in memory through the `signal` you passed. It stops counting as a running render once it is garbage collected.

## 0.8.0

### Patch Changes

- [#108](https://github.com/smoove-dev/smoove/pull/108) [`43968c3`](https://github.com/smoove-dev/smoove/commit/43968c3bb445b8b439ec9237a780de959ec5d146) Thanks [@shemi](https://github.com/shemi)! - Destroying a `Video` while its file loads, or during a seek, no longer makes a server render wait forever. The frame finishes without the video, and later frames render.

  Related fixes:

  - Suspending the composition while a video loads no longer makes a render wait, and a render of a suspended composition no longer opens the video again.
  - Destroying an `Audio` that uses `introspect` stops its download. When its server can't be reached, the frame no longer waits, and the requests end. `buildEnvelope` takes a `signal`: aborting it stops the download and rejects, also when the server never answers.
  - A `play()` that waits for assets no longer starts the clock after the composition was destroyed.
  - Destroying or suspending media while it loads no longer logs a failed load.

- [#110](https://github.com/smoove-dev/smoove/pull/110) [`3263853`](https://github.com/smoove-dev/smoove/commit/32638536e2944c410db3a71c9996ac59abb551ea) Thanks [@shemi](https://github.com/shemi)! - `Flex` and `Block` can wrap. `flexWrap: "wrap"` starts a new line when the next child doesn't fit, and the container hugs all its lines. `rowGap` and `columnGap` set the space in one direction, and `gap` still sets both.

- [#114](https://github.com/smoove-dev/smoove/pull/114) [`afbe311`](https://github.com/smoove-dev/smoove/commit/afbe311635fbba0703f292edb24eb986675de529) Thanks [@shemi](https://github.com/shemi)! - An image server that accepts a request and then goes silent no longer holds a server render. The request now fails after 30 seconds without any data. As before, an image that fails to load is logged and left out of the frame. A slow server that keeps sending still works.

  Aborting a render now ends its open image requests too. When you render the same composition again, those images are loaded again. If another render of the same composition is still running, its images stay. Destroying an image ends its request as well.

  When a server answers a video, sound or image request with an error, the message now shows only the status code, without the text the server sent with it.

  In a server render, a custom image `loader` now receives a `signal` in its second argument, so it can end its own request when the render is aborted.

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

- [#109](https://github.com/smoove-dev/smoove/pull/109) [`f700002`](https://github.com/smoove-dev/smoove/commit/f700002c48c410962f2cd7f76cca889affac7f9b) Thanks [@shemi](https://github.com/shemi)! - `Text`: a typewriter wraps its text once instead of on every frame, and a fade
  no longer copies the whole text for each fading letter. Fading words are drawn
  from the lines the text already holds, so typing costs about as much as plain
  text, and a finished typewriter does nothing until something changes.

  A highlight's `progress` now sweeps by width instead of jumping from letter to
  letter. It fills one line after the other, and runs from the right in
  right-to-left text:

  ```ts
  new Text({
    text: "Soft fabric, solid stitching.",
    highlights: [{ start: 0, end: 11, background: "#f0c000", progress: 0.37 }],
  });
  ```

  `progress` outside 0 to 1 counts as the nearest of the two.

- [#113](https://github.com/smoove-dev/smoove/pull/113) [`7eaded6`](https://github.com/smoove-dev/smoove/commit/7eaded6e804128f6510f0b6e518952e090980af8) Thanks [@shemi](https://github.com/shemi)! - Text in a row lands where `alignItems` puts it. With `center` or `flex-end` it could sit too high, because the row took the text to be taller than it is.

  A row without a height is now as tall as text in it that wraps. It was one line tall before. A row with a height but no width no longer wraps its text at that height, so a label in a `Block` with only a `height` stays on one line. If a long text in such a row relied on that wrapping, give it a `width` or `maxWidth`.

  `setText` on a `Text` outside a `Flex` or `Block` fits the box to the new text. Longer text used to wrap in the old box.

  That also moves a `Text` outside a layout with `align: "center"` or `align: "right"` and no `width`: its lines are aligned in the new box, which still starts at the same `x`. To keep them centred or right-aligned in one place while the text changes, set a `width`.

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

- [#97](https://github.com/smoove-dev/smoove/pull/97) [`83a29c2`](https://github.com/smoove-dev/smoove/commit/83a29c24f3f5a8e42746a5b029c7162a5b6a55c9) Thanks [@shemi](https://github.com/shemi)! - A server render no longer retries forever when a `Video` or `Audio` is on a server that can't be reached. After four failed requests in a row that bring no data, the frame or the export throws an error that names the file. A connection that drops now and then is fine as long as data keeps coming. A file the server refuses, such as a 404, fails on the first request. A server that accepts the connection and then never answers can still hold a render for a long time.

  This also covers a server that goes away in the middle of a render. Once the server is back, the same composition renders again. A video that failed to load is loaded again on the next frame that shows it.

  **Breaking:** in a server render, a `Video` whose seek fails now fails the frame. Before, the error was only logged and the frame kept an older picture. This includes custom video sources: when `seek()` rejects, `renderFrame()` rejects with the same error. An export that used to finish with wrong frames can throw now. To keep the old behavior in a custom source, catch the error in its `seek()` and resolve.

  Errors about a file on a server leave out the password and the query string of its URL.

  An `Audio` with `introspect` on is not covered yet: analyzing its file still retries without a limit.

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

## 0.6.0

### Minor Changes

- [#86](https://github.com/smoove-dev/smoove/pull/86) [`7bad6fc`](https://github.com/smoove-dev/smoove/commit/7bad6fcb102eecb8e5b90282fa97ce0124199710) Thanks [@shemi](https://github.com/shemi)! - **Breaking:** a root `Flex` or `Block` with a `width` or `height` of `0` or `"0%"` is now that size. A root is one added straight to a `Sequence`, `Clip` or `Group`. It used to size to its content instead, so a box growing from 0 showed at full size on its first frame. Negative sizes changed the same way and now count as 0.

  If you passed `0` to size a root to its content, leave the size out or pass `"auto"`:

  ```ts
  new Flex({ width: 0 }); // before: as wide as its content. Now: 0 wide
  new Flex({ width: "auto" }); // as wide as its content
  ```

  A `Flex` or `Block` inside another one already worked this way.

### Patch Changes

- [#86](https://github.com/smoove-dev/smoove/pull/86) [`7bad6fc`](https://github.com/smoove-dev/smoove/commit/7bad6fcb102eecb8e5b90282fa97ce0124199710) Thanks [@shemi](https://github.com/shemi)! - `block.clone()` paints its own background and border. The clone used to draw the original's border, and changes to the clone's background stayed hidden. `removeChildren()` and `destroyChildren()` on a `Block` keep its background and border too.

- [#86](https://github.com/smoove-dev/smoove/pull/86) [`7bad6fc`](https://github.com/smoove-dev/smoove/commit/7bad6fcb102eecb8e5b90282fa97ce0124199710) Thanks [@shemi](https://github.com/shemi)! - `Block` takes `overflow: "hidden"`, which cuts its children to the box, rounded corners included:

  ```ts
  const card = new Block({
    width: 400,
    height: 300,
    cornerRadius: 24,
    overflow: "hidden",
  });
  card.add(photo);
  ```

  The cut follows the inside of the border, as in CSS, and the Block's own shadow and border stay whole. The default is `"visible"`, so existing Blocks draw as before.

  The layout checks behind `smoove agent check` judge only the part of a photo or text that such a Block shows, so a clipped photo no longer warns about running off the canvas.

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

- [#89](https://github.com/smoove-dev/smoove/pull/89) [`b3b956a`](https://github.com/smoove-dev/smoove/commit/b3b956ab6f9f68d27e6492a5f02b9613d054df5c) Thanks [@shemi](https://github.com/shemi)! - A child with a percentage size works in a `Flex` or `Block` that hugs its content. The container used to get a width or height of `NaN`, and the child was 0 wide.

  ```ts
  const row = new Flex({ height: 100 }); // no width, so it hugs
  row.add(new Block({ width: "50%", height: 40 }));
  row.add(new Block({ width: 60, height: 60 }));
  row.width(); // 60, and the first child is 30 wide
  ```

  Sizes now follow CSS. The container is sized first, with the child counted at its content size, and a percentage width is then a share of the result. A percentage height counts as `"auto"` unless something other than the content sets the container's height. An image with a percentage on one side keeps its ratio.

  Inside an item that grows in a sized container, a percentage is still a share of the size the item grows to, so text wraps there as before. A percentage followed by another child no longer breaks such an item.

- [#84](https://github.com/smoove-dev/smoove/pull/84) [`69295fd`](https://github.com/smoove-dev/smoove/commit/69295fdf567d2f652b0ca991e318d5edfc5acd3e) Thanks [@shemi](https://github.com/shemi)! - Font names with a word that starts with a digit now work in the browser. The browser rejected these names because they went in without quotes.

  - `Text` loads and measures a plain `fontFamily` such as `Source Sans 3`. It used to keep the width of a fallback font.
  - `Text` and `TextPath` measure and draw one-word names such as `8bit` in the right font, including from a `Font` node.

  Text in these fonts can change width, so lines may wrap differently and anything placed around the text can move.

- [#88](https://github.com/smoove-dev/smoove/pull/88) [`5243b8d`](https://github.com/smoove-dev/smoove/commit/5243b8d1a5262e92acd7b77e59365ea0d31c6029) Thanks [@shemi](https://github.com/shemi)! - `Flex` and `Block` take a `direction`. Set it to `"rtl"` and rows start at the right, and a column's `flex-start` and `flex-end` swap sides. Every `Flex`, `Block` and `Text` inside inherits it, unless it sets its own.

  ```ts
  const row = new Flex({ width: 600, direction: "rtl", gap: 16 });
  row.add(icon, new Text({ text: "שלום world!", fontSize: 32 }));
  ```

  Padding, margins, borders and corner radii keep the side they name. The default is `"ltr"`, and left-to-right layouts come out the same as before, with one fix: a `Text` with a `maxWidth` that is centered, right-aligned or right-to-left is now painted inside its box in a `Flex` or `Block`.

## 0.5.6

### Patch Changes

- [#80](https://github.com/smoove-dev/smoove/pull/80) [`104ba9e`](https://github.com/smoove-dev/smoove/commit/104ba9ec058277ab1cd89ae25483b92d92dd9cb4) Thanks [@shemi](https://github.com/shemi)! - Three layout fixes for `Flex` and `Block`:

  - A short `Text` in a row stays on one line. Its width could be rounded down to a pixel less than it needed, which pushed the last word onto a second line. Boxes that hug a label can come out one pixel wider.
  - A `row-reverse` or `column-reverse` container with no size of its own hugs its children. Its width or height used to be `NaN`.
  - `alignItems: "flex-end"` in a `Block` that hugs its height accounts for `borderSize`. The child used to sit too low by the width of the border.

  ```ts
  const row = new Flex({ flexDirection: "row-reverse", gap: 10 });
  row.add(new Text({ text: "Hello world", fontSize: 16 }));
  ```

- [#76](https://github.com/smoove-dev/smoove/pull/76) [`cd6be85`](https://github.com/smoove-dev/smoove/commit/cd6be8544f1b0286a39803b43704bfed9e7cd437) Thanks [@shemi](https://github.com/shemi)! - `Text` takes a `direction`. Set it to `"rtl"` and a line that mixes Hebrew or Arabic with English puts its words in the right order, starts at the right side of its box, and types itself out in reading order.

  ```ts
  new Text({ text: "שלום world", direction: "rtl", width: 600, fontSize: 40 });
  ```

  Highlights, the typewriter and its cursor now land on the right letters in any text with Hebrew or Arabic in it, with or without `direction`. `letterSpacing` no longer reverses Hebrew or pulls joined Arabic letters apart. Text that only reads left to right renders as before.

## 0.5.5

### Patch Changes

- [#75](https://github.com/smoove-dev/smoove/pull/75) [`a21b0fc`](https://github.com/smoove-dev/smoove/commit/a21b0fc6a2a6647521b26a674f784c520d0aa31c) Thanks [@shemi](https://github.com/shemi)! - A `Text` with a bare `fontFamily` now loads the font files its own letters need. Google Fonts splits a family into one file per alphabet, and `Text` only asked for the file that covers a space, so Hebrew or Cyrillic could be measured against a fallback font and keep the wrong width. `setText()` asks again when it brings in new letters, and the text re-measures once they load.

  ```ts
  const title = new Text({ text: "Hello", fontFamily: "Heebo", fontSize: 80 });
  title.setText("שלום");
  ```

## 0.5.4

### Patch Changes

- [#59](https://github.com/smoove-dev/smoove/pull/59) [`cc01582`](https://github.com/smoove-dev/smoove/commit/cc0158228a8d2e2693c7b19c9146721240425c07) Thanks [@shemi](https://github.com/shemi)! - `@smoove/core` bundles for the browser with no setup. A plain Vite app that imports it used to fail with `"createRequire" is not exported by "__vite-browser-external"`, or build and then throw on load in Vite 8, because the layout engine it depends on (flexily) imported `node:module`. If you stubbed `node:module` to get past that, you can delete the stub and write only this:

  ```ts
  import { Sequence } from "@smoove/core";
  ```

  flexily is now pinned to 0.8.1. Layouts don't move: later versions round text widths to whole pixels, which can break a label onto a second line.

## 0.5.3

### Patch Changes

- [#54](https://github.com/smoove-dev/smoove/pull/54) [`54a320b`](https://github.com/smoove-dev/smoove/commit/54a320b2552e1eaa00b622647c70c895d926dec7) Thanks [@shemi](https://github.com/shemi)! - Photos keep their shape. `npx smoove agent check` has a new `layout/stretched` finding for a picture or video drawn at a different shape from its source, by `objectFit: "fill"` in a box of another shape or by scaling one axis more than the other. It's an error once it holds. Scale on a scene's own layer, like a `flip` transition, doesn't count.

  `media_info` now reads still images too, and reports a photo's size and shape as it draws, with a phone's rotation tag applied. Videos report their shape as well, and `asset_add` names it when it adds a picture.

## 0.5.2

### Patch Changes

- [#52](https://github.com/smoove-dev/smoove/pull/52) [`9ebd2b3`](https://github.com/smoove-dev/smoove/commit/9ebd2b3a0f3b574d177682fc9d5adfc08d695148) Thanks [@shemi](https://github.com/shemi)! - Server renders and composition tests no longer run out of memory on compositions with video.

  skia-canvas records every draw and replays the whole recording on each pixel read, and `clearRect` only adds to that recording. The Node video source, every Sequence layer and `captureCanvas()` cleared that way each frame, so they kept every frame they ever drew. A one-minute 1080p `Video` grew a `smoove test` run past 6 GB within a minute, and rendering it slowed from 16 fps to 8 fps before running out of memory. These canvases now `reset()` instead, which drops the recording. The same composition now renders all 1,817 frames at about 62 fps with memory flat under 1 GB.

## 0.5.1

### Patch Changes

- [#51](https://github.com/smoove-dev/smoove/pull/51) [`2c0d29e`](https://github.com/smoove-dev/smoove/commit/2c0d29e6e7a6772993a923bdf5588144671d6c75) Thanks [@shemi](https://github.com/shemi)! - Fixes from building a 30-second explainer in a fresh studio project.

  - `npx smoove agent check` no longer fails with "Maximum update depth exceeded" on a long composition. The contrast sweep drove the studio's React views through every sample; the studio now holds them while a check, snapshot or sheet draws frames, and they catch up once afterwards.
  - `appearsBy(selector, at)` passes when every match has been visible on some frame up to `at`, so a caption that fades out before `beats.hook.end` still counts. When a shared selector has a match that comes later, the finding says so and suggests a name of its own.
  - The contrast check leaves a Text that's partway through a fade for the frames where it holds, so a fade in or out no longer needs an allow entry.
  - A contact sheet's tile for a beat is two thirds of the way from its settled frame to its last frame before the next beat, instead of that last frame, so a scene that fades out shows up whole. Beats gain `heldTo`, the last frame of that held stretch, which the checks use as before.
  - After a hot reload that changes a composition's props schema, the studio fits the props someone edited to the new schema: dropped keys go, new keys get their defaults, and edits to keys that stay are kept.
  - `smoove test` hands its arguments to Vitest (`smoove test compositions/intro -t checks --reporter=default`), and a test gets a minute by default, so a check sweep over a long composition doesn't time out.

## 0.5.0

### Patch Changes

- [#44](https://github.com/smoove-dev/smoove/pull/44) [`6aa4d05`](https://github.com/smoove-dev/smoove/commit/6aa4d053bf7ecd8f167e709259800e42b1fdbe5c) Thanks [@shemi](https://github.com/shemi)! - `smoove agent check`: one command that sweeps a composition for what you'd otherwise catch by watching, and names the node, frames, beat and source line of each finding. It lints the project for code that breaks scrubbing, then, in the studio's headless tab, compares jumped-to frames with playback, finds layout children moved by x or y, text cut by an ellipsis or running off the canvas, low contrast against what's really behind the text, colors and fonts outside the declared palette, frozen stretches, and the intents in a composition's checks file. `@smoove/core/testing` gains `runChecks`, `defineChecks` and the intents `appearsBy`, `before`, `staysInFrame` and `keepsMoving`, so a test can hold a composition to the same checks. `@smoove/core` exports `parseColor`, `contrastRatio` and `relativeLuminance`. A studio registry entry takes an optional `checks` import.

- [#41](https://github.com/smoove-dev/smoove/pull/41) [`c5bb99c`](https://github.com/smoove-dev/smoove/commit/c5bb99ce9abc55596d08d657ab4667396d34e15c) Thanks [@shemi](https://github.com/shemi)! - The `smoove` command. Run it from a studio project: `smoove agent start` runs the dev server in the background and prints the URL to give the user, `smoove agent snap` and `smoove agent sheet` write a frame or a contact sheet (one tile per beat) as a PNG, `smoove agent timeline` lists the beats and sequences in frames, `smoove agent seek` moves the user's playhead, and `smoove render` renders through the studio's queue. Every command takes `--json`. A request about a composition nobody has open goes to a headless Chrome the dev server starts on its own, so looking never changes what the user sees.

  In core, `plan()` names each marker after its key (`marker.name`), and a composition takes its plan with `new Composition({ plan })` or `comp.setPlan()`, so tools can find each beat. In the preview, a video that's still loading now holds `renderFrame()` until it can draw the requested frame.

- [#46](https://github.com/smoove-dev/smoove/pull/46) [`bf5e04f`](https://github.com/smoove-dev/smoove/commit/bf5e04ffb1c27b9176cebd7557f5eb807aeffe2f) Thanks [@shemi](https://github.com/shemi)! - A studio project is now just its compositions. The studio app ships inside `@smoove/studio` and runs from there, so `npm create smoove studio` writes a `compositions/` folder, an empty `smoove.config.ts`, and a `package.json` with every smoove package installed, and studio updates arrive with the package.

  Each composition is a folder under `compositions/` with an `index.ts` that default-exports its registry entry. The studio finds them itself, so there's no `registry.ts` to edit: add a folder and it shows up in the sidebar. A folder without an `index.ts`, or two folders with the same id, is reported by name in the terminal and in the studio.

  `smoove.config.ts` takes `defineConfig({ name, logo, primaryColor, render })`. `render: false` hides the render buttons and the queue and turns the render routes off.

  `npx smoove studio detach` copies the app into the project's `studio/` folder for good, when you want to change the studio itself. The copy keeps finding compositions and reading `smoove.config.ts` through the new `smooveStudio()` Vite plugin (`@smoove/studio/vite`).

  `smoove()` from `@smoove/vite` takes a `root` option, for when the project root isn't Vite's root. In core, `defineChecks()` and `runChecks()` accept a composition with typed props.

  To move an existing studio project over: move `src/compositions/*` to `compositions/`, delete the app files (`src/`, `vite.config.ts`, `react-router.config.ts`, `vitest.config.ts`), add `smoove.config.ts`, and take the scripts, dependencies and `tsconfig.json` from a fresh `npm create smoove studio`. Projects that keep their own app keep working as they are.

## 0.4.2

### Patch Changes

- [#36](https://github.com/smoove-dev/smoove/pull/36) [`5b2420d`](https://github.com/smoove-dev/smoove/commit/5b2420da72645d8c30c4bd90a2e9f9b93c151f44) Thanks [@shemi](https://github.com/shemi)! - A `Text` with no width now re-measures when its font face finishes loading. It used to keep the width it measured against the fallback face, so a label in a wider face got clipped, most visibly with `wrap: "none"`. Now it hugs the loaded glyphs, as the fonts guide promises, and no longer needs an explicit width.

  ```ts
  const mono = new IBMPlexMono({ weights: ["400"] });
  seq.add(mono);
  seq.add(
    new Text({
      text: "radius 6  stroke 2  snappy",
      font: mono.face("400"),
      fontSize: 26,
      wrap: "none",
    }),
  );
  ```

  `setFont()` re-hugs the same way, on the swap and again when the new face loads.

## 0.4.1

### Patch Changes

- [#34](https://github.com/smoove-dev/smoove/pull/34) [`cc4cd88`](https://github.com/smoove-dev/smoove/commit/cc4cd88ee6416aaf6989a280fa9e509a2634644b) Thanks [@shemi](https://github.com/shemi)! - A `Flex` or `Block` inside a plain `Group` now reflows during playback. Every frame, a `Sequence` or `Clip` lays out each layout below it that no other layout places, at any depth, so a component that wraps its layout in a `Group` for a transform plays and seeks correctly. Before, only layouts added straight to the `Sequence` or `Clip` were reflowed, and one behind a `Group` painted at stale positions on a seek.

  ```ts
  const body = new Group({ x: 540, y: 900, scaleX: 1.1, scaleY: 1.1 });
  clip.add(body);
  body.add(row); // a Block: now laid out every frame, no measure() call needed
  ```

  `measure()` lays out the root that actually places the node, so a layout behind a `Group` that itself sits inside another layout measures correctly too.

  A plain `Group` can also sit directly in a `Flex`/`Block` now. It's placed at its slot; before, the layout pass threw.

- [#34](https://github.com/smoove-dev/smoove/pull/34) [`cc4cd88`](https://github.com/smoove-dev/smoove/commit/cc4cd88ee6416aaf6989a280fa9e509a2634644b) Thanks [@shemi](https://github.com/shemi)! - `Text` highlights repaint on their own. Mutate a highlight in place from an updater (`hl.progress = …`, or move `start`/`end` to box the word being spoken) and the marks update on the same frame, wherever the `Text` sits. Before, a `Text` added straight to a sequence, with no typewriter and no flex parent, only repainted after a call to the internal `_layoutText()`.

  ```ts
  const spoken: HighlightConfig = { start: 0, end: 5, background: "#FFD43B" };
  const caption = new Text({
    text: "hello world",
    fontSize: 72,
    highlights: [spoken],
  });
  seq.add(caption);
  seq.register((frame) => {
    spoken.progress = interpolate(frame, [0, 4], [0, 1], {
      extrapolateRight: "clamp",
    });
  });
  ```

  Replacing the array with `setAttr("highlights", [...])` repaints right away. A frame where no highlight changed skips the repaint.

- [#34](https://github.com/smoove-dev/smoove/pull/34) [`cc4cd88`](https://github.com/smoove-dev/smoove/commit/cc4cd88ee6416aaf6989a280fa9e509a2634644b) Thanks [@shemi](https://github.com/shemi)! - Every `npm create smoove` project is testable from the first install. The studio and both composition templates ship vitest, a `test` script, a vitest config with the smoove plugin, a setup file that loads the server renderer's Node canvas and font loaders, and a sample test for the hello-smoove composition. `npm test` passes on a fresh scaffold, and the "Next steps" note mentions it.

  `probeAt` and `countAt` in `@smoove/core/testing` now accept a composition with typed props. A `Composition<{ slogan: string }>` used to fail to type-check against them, so a test for any composition with props needed a cast.

  ```ts
  const comp = new Composition({
    id: "intro",
    fps: 30,
    durationInFrames: 90,
    width,
    height,
    props: { slogan: "hi" },
  });
  probeAt(comp, { time: 1 }, ".title"); // type-checks
  ```

- [#34](https://github.com/smoove-dev/smoove/pull/34) [`cc4cd88`](https://github.com/smoove-dev/smoove/commit/cc4cd88ee6416aaf6989a280fa9e509a2634644b) Thanks [@shemi](https://github.com/shemi)! - Add `Text.getText()`, the read side of `setText()`. It returns the full content you set, even while an ellipsis trims the line or a typewriter is halfway through, so a test can check a counter or a caption without reaching into private fields.

  ```ts
  counter.setText("45,999");
  counter.getText(); // "45,999"
  ```

## 0.4.0

### Minor Changes

- [#32](https://github.com/smoove-dev/smoove/pull/32) [`7afbe52`](https://github.com/smoove-dev/smoove/commit/7afbe528fb59a5615c8c8dc522c290d5c54d70af) Thanks [@shemi](https://github.com/shemi)! - `Block` borders now follow the CSS box model.

  Three things change, all of them visible.

  Per-edge `borderColor` and `borderSize` are painted rather than collapsed. The
  types have always accepted `[top, right, bottom, left]`, but the implementation
  stroked the whole outline at the largest of the four widths in the first colour.
  Edges that differ are now drawn as four mitred bands, clipped to the corner
  radius; a uniform border still takes the single-stroke path, so dashes and
  rounded corners are unaffected.

  A border occupies layout space. It insets the content box the way CSS does,
  without changing the node's own size — a 20px border on a 240x120 `Block` now
  leaves 200x80 for its children, where before the border reserved nothing and
  overlapped its own content.

  A border paints inside the box. Canvas centres a stroke on its path, so a border
  used to sit half outside the node's bounds. It is now drawn wholly inside, which
  moves a uniform border inward by half its width. At the 1-4px borders most
  layouts use the shift is a pixel or two; a thick border will move noticeably.

  `borderStyle: "dashed"` still requires a uniform border. Dashes ride a stroked
  path, which per-edge painting replaces with filled polygons, so a dashed border
  whose edges differ paints solid instead.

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

### Patch Changes

- [#29](https://github.com/smoove-dev/smoove/pull/29) [`db1ff40`](https://github.com/smoove-dev/smoove/commit/db1ff40dde7e490867d1f344b78389c5ceec2326) Thanks [@shemi](https://github.com/shemi)! - Add `@smoove/effects` with `flameWrap`: fire wrapped around a node, with heat distortion, sparks, a molten rim, smoke and scorching. It wraps the node's rounded box by default (`radius` to match your corners) or its alpha edge with `shape: "silhouette"`, so a burning `Text` burns letter by letter. Nodes and Sequences gain an `effects` chain (`card.effects([flameWrap()])`), and effects read the frame clock, so a burn scrubs and renders the same in the browser and on the server.

  The WebGL bridge moves from `@smoove/transitions` into `@smoove/core` so both transitions and effects share one compositor. Everything is re-exported from `@smoove/transitions`, so existing imports keep working.

- [#32](https://github.com/smoove-dev/smoove/pull/32) [`7afbe52`](https://github.com/smoove-dev/smoove/commit/7afbe528fb59a5615c8c8dc522c290d5c54d70af) Thanks [@shemi](https://github.com/shemi)! - Fix two layout bugs found by the new layout conformance suite.

  An `Image` with no explicit `width`/`height` measured 0x0 and contributed
  nothing to a `Flex`/`Block`, even though every other leaf reports its intrinsic
  size. It now measures its bitmap's natural dimensions, matching the raw
  `Konva.Image` fallback and the documented behaviour.

  Content added to a `Sequence` after that sequence was already activated at the
  current frame was never laid out until the playhead moved — which included the
  common `comp.add(seq)` then build then `setFrame(0)` order, leaving frame 0
  un-laid-out for a first paint or a headless still capture. The frame dedupe in
  `Composition.setFrame` and `Sequence._apply` now takes the scene-graph structure
  version into account, so a structural change makes the same frame worth
  re-applying.

## 0.3.6

### Patch Changes

- [#27](https://github.com/smoove-dev/smoove/pull/27) [`8e7bbc1`](https://github.com/smoove-dev/smoove/commit/8e7bbc1268451777fc4223d5f8b88534ad748cec) Thanks [@shemi](https://github.com/shemi)! - Add `@smoove/core/testing` probes, `Text.setFontSize`, CSS corner clamping on
  `Image`, and a seeded `random`.

  The new `@smoove/core/testing` subpath answers "what is on screen at this
  frame" from a test. `probe(comp, selector)` reports each matching node's
  stage-space box, effective opacity, whether it actually paints, and the fill it
  resolved to; `probeAt(comp, at, selector)` drives the clock first, by frame or
  by `{ time }` in seconds; `countAt` is the count of what paints. A spec that
  says "26 elements at 6.0s" is now one assertion instead of a session in the
  browser console. `Block` reports its resolved background through the same
  probe, which it could not before because a `Block` paints through an internal
  rect.

  `Text` gained `fontSize()` and `setFontSize()`. Resizing text after
  construction meant destroying the node and rebuilding it, and tracking the size
  in composition state because nothing read it back. `fontSize()` reports the
  size the glyphs actually render at, so with `fitText` you get the fitted size
  rather than the one you asked for.

  `Image` now clamps its corner radii the way CSS does: when two radii sharing an
  edge overflow it, all four scale by one common factor. `cornerRadius: 9999` on
  a square is the standard way to ask for a disc, and it used to draw a squircle.

  `random(seed)` is a seeded generator (`range`, `int`, `pick`) for compositions
  that need scatter. `Math.random` breaks frame purity, so every composition was
  hand-rolling one of these with its own constants.

## 0.3.5

### Patch Changes

- [#23](https://github.com/smoove-dev/smoove/pull/23) [`e3df493`](https://github.com/smoove-dev/smoove/commit/e3df49360b6c2746a24b89895a98939e8ce1a5e4) Thanks [@shemi](https://github.com/shemi)! - feat: Clip nested timelines and shareable components. `Clip` is a range-gated, tickable Group with Sequence's option set (`from`/`durationInFrames`/`until`/`span`), nestable to any depth; components are plain functions returning a Clip. Updaters on Sequence and Clip now receive a second `FrameInfo` argument (`{ time, fps, durationInFrames, globalFrame }`). Every smoove node gains `getComposition()`/`getSequence()`/`getClip()`, and Composition/Sequence/Clip gain structure-version-cached `query()`/`queryOne()`. Sequence's internals moved onto a shared timeline mixin; public behavior is unchanged. Also fixes a flex layout bug: children of an `alignItems: "center"`/`"flex-end"` container with a hug (auto) cross size rendered at NaN positions (flexily computes the cross offset against the unresolved size); write-back now re-derives the offset from the resolved sizes.

## 0.3.4

### Patch Changes

- [#21](https://github.com/smoove-dev/smoove/pull/21) [`f965fa3`](https://github.com/smoove-dev/smoove/commit/f965fa3ecb66d99a395eed79aab14f3c1f888420) Thanks [@shemi](https://github.com/shemi)! - Declared timeline markers for planning a composition up front. `new Marker({ start, durationInFrames })` creates a named time range directly (start accepts any anchor, so markers chain: `start: intro.end`), and `plan()` lays out a whole set of named beats in one call with per-beat gap/overlap offsets. `Composition` now accepts a marker point as `durationInFrames` (resolved lazily, so the comp ends where the last beat ends), and `Sequence` gains `span: marker` as sugar for covering exactly a marker's range. Declared and Series-derived markers interoperate: either can anchor the other.

## 0.3.3

## 0.3.2

### Patch Changes

- [`e21d9ca`](https://github.com/smoove-dev/smoove/commit/e21d9ca2f2e94742bda897c855e8332a1b032804) Thanks [@shemi](https://github.com/shemi)! - Lifetime-independent measurement: `measure(node, { at? })` (also `.measure()` on every smoove wrapper) lays a node out on demand and returns its stage-space bounds, even inside a sequence that has never been on screen. Pass `{ at }` to measure at any local frame of the owning sequence; active sequences are restored to their live frame afterwards. `Text` measurements include per-line rects, glyph-tight ink bounds, and the alphabetic baseline, so masks and underlines can anchor to real glyph edges.

## 0.3.1

### Patch Changes

- [#17](https://github.com/smoove-dev/smoove/pull/17) [`f94883e`](https://github.com/smoove-dev/smoove/commit/f94883ea196f7bc435f2f5ca7122aa54c40574f3) Thanks [@shemi](https://github.com/shemi)! - Timeline markers: name a scene in a `Series` or `TransitionSeries` and anchor anything to it. `series.marker("code")` returns a lazily-resolving handle with `start`, `end`, and `settled` points (each offsettable via `.add(n)`); `from:` accepts a marker anywhere a frame number worked, `Sequence` gains a marker-aware `until:`, and standalone sequences hand out their own via `sequence.marker()`. Retime a beat and every cue anchored to it moves in lockstep.

## 0.3.0

### Minor Changes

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

## 0.2.0

### Minor Changes

- [#11](https://github.com/smoove-dev/smoove/pull/11) [`194d6b2`](https://github.com/smoove-dev/smoove/commit/194d6b28bd7c6f804343038c4f91626766f8a912) Thanks [@shemi](https://github.com/shemi)! - `Audio` gains a `trim: { start, play }` play-window as friendlier sugar over `trimBefore`/`trimAfter` (maps to `trimBefore = start`, `trimAfter = start + play`), and `volume` now accepts values above `1` to amplify — honored by the preview Web Audio path and the render mux (the legacy `HTMLAudioElement` source still caps at `1`).

- [#10](https://github.com/smoove-dev/smoove/pull/10) [`1d08c62`](https://github.com/smoove-dev/smoove/commit/1d08c623b1efa3864257ccdbfcff8d9210246821) Thanks [@shemi](https://github.com/shemi)! - Add a `Group` container to `@smoove/core` — a thin `Konva.Group` subclass stamped with a marker attr (`isGroupNode`), mirroring how the media nodes flag themselves. Apps get the plain transform/grouping container without reaching into `Konva.*`, and the mark lets tooling tell author-created groups apart from the internal groups smoove builds inside `Text`/`Flex`. For automatic layout, reach for `Flex`/`Block`.

- [#12](https://github.com/smoove-dev/smoove/pull/12) [`bce47d8`](https://github.com/smoove-dev/smoove/commit/bce47d880632b3c3149368f8416772c7b35c15c5) Thanks [@shemi](https://github.com/shemi)! - Add `Text#setFill(color)` and `Text#setFont(font)` for post-construction mutation. `setFill` recolors without re-measuring; `setFont` swaps the face, re-lays-out, and re-lays-out again once the new face loads. Removes the need for the transparent-`highlight` tint workaround when animating text color.

- [#13](https://github.com/smoove-dev/smoove/pull/13) [`3139b13`](https://github.com/smoove-dev/smoove/commit/3139b13a10f650e625096e17b7dab07f28763010) Thanks [@shemi](https://github.com/shemi)! - `Text` now re-measures a bare `fontFamily` string once its webfont loads (browser). Previously only the declarative `font` prop reported readiness; a plain `fontFamily` measured against a fallback face and clipped (the "Comfortaa → Rote" bug), forcing an explicit `width` workaround. Core now probes `document.fonts.load(shorthand)` for the family and re-lays-out when it settles — no-op on the server (faces register up front) and harmless for missing/system fonts (it never rejects). Prefer the `font` prop with a `Font` for guaranteed buffering; its `whenReady()`/`isLoaded` remain the reliable readiness signal (unlike `document.fonts.check`, which reports `true` for fonts that don't exist).

## 0.1.8

## 0.1.7
