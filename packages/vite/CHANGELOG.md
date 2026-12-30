# @smoove/vite

## 0.10.2

### Patch Changes

- Updated dependencies []:
  - @smoove/agent@0.10.2

## 0.10.1

### Patch Changes

- Updated dependencies []:
  - @smoove/agent@0.10.1

## 0.10.0

### Minor Changes

- [#130](https://github.com/smoove-dev/smoove/pull/130) [`d742e75`](https://github.com/smoove-dev/smoove/commit/d742e7581500ee3dd6085bb4f8583b406fe67c70) Thanks [@shemi](https://github.com/shemi)! - Breaking: `frameupdate` and `fullscreenchange` no longer bubble or cross shadow roots. Listen for them on the player itself:

  ```ts
  player.addEventListener("frameupdate", (e) => draw(e.detail.frame));
  ```

  The player now sends one `fullscreenchange` when it enters or leaves fullscreen. It used to send dozens, and also sent them when something else on the page went fullscreen. Inside a shadow root, `isFullscreen()` is now right and the fullscreen button can leave fullscreen.

  The script-tag player leaves the page's own `window.Konva` alone. Its copy is at `window.SmooveKonva`, and it sets `window.Konva` only when the page has none. Compositions built with `?comp-url` now read `window.SmooveKonva` first, and still work with older players. A composition built with an older version has to be rebuilt only if it runs on a page with its own Konva.

  The player now has `role="group"`, unless you set a role, so screen readers announce its `aria-label`. A player with `aria-hidden="true"` is no longer a tab stop.

### Patch Changes

- Updated dependencies []:
  - @smoove/agent@0.10.0

## 0.9.1

### Patch Changes

- Updated dependencies []:
  - @smoove/agent@0.9.1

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

- Updated dependencies []:
  - @smoove/agent@0.9.0

## 0.8.0

### Patch Changes

- Updated dependencies [[`6b34c29`](https://github.com/smoove-dev/smoove/commit/6b34c296ed8ec783ba9d82b59436fca562da2a3f)]:
  - @smoove/agent@0.8.0

## 0.7.0

### Patch Changes

- Updated dependencies []:
  - @smoove/agent@0.7.0

## 0.6.0

### Patch Changes

- Updated dependencies []:
  - @smoove/agent@0.6.0

## 0.5.6

### Patch Changes

- Updated dependencies []:
  - @smoove/agent@0.5.6

## 0.5.5

### Patch Changes

- Updated dependencies []:
  - @smoove/agent@0.5.5

## 0.5.4

### Patch Changes

- [#56](https://github.com/smoove-dev/smoove/pull/56) [`8b48b8f`](https://github.com/smoove-dev/smoove/commit/8b48b8fbb5e9c035f8556ac747ae53ab6c60409d) Thanks [@shemi](https://github.com/shemi)! - `?comp-url` modules now load their video, audio, images and fonts from separate hashed files in the build's assets folder, instead of carrying them inline as base64. Modules are smaller, media caches on its own, and video can stream with byte-range requests. A new `compAssetBase` option points those files at another origin, such as a storage bucket that mirrors the assets folder:

  ```ts
  smoove({ compAssetBase: "https://media.example.com" });
  ```

- Updated dependencies []:
  - @smoove/agent@0.5.4

## 0.5.3

### Patch Changes

- Updated dependencies [[`54a320b`](https://github.com/smoove-dev/smoove/commit/54a320b2552e1eaa00b622647c70c895d926dec7), [`54a320b`](https://github.com/smoove-dev/smoove/commit/54a320b2552e1eaa00b622647c70c895d926dec7)]:
  - @smoove/agent@0.5.3

## 0.5.2

### Patch Changes

- Updated dependencies []:
  - @smoove/agent@0.5.2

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

## 0.5.0

### Patch Changes

- [#39](https://github.com/smoove-dev/smoove/pull/39) [`a5ef1f7`](https://github.com/smoove-dev/smoove/commit/a5ef1f7687310f6047cd5c8a14073c0315a69bfc) Thanks [@shemi](https://github.com/shemi)! - A coding agent can now see the studio. The new `@smoove/agent` package is a dev-server bridge: while the studio runs, an agent asks the open tab for its status, moves it to a composition and frame, and gets a frame back as a PNG under `.smoove/snaps/`, drawn by the real tab without moving the user's playhead. `@smoove/vite` mounts the bridge in development (turn it off with `smoove({ agent: false })`), it writes `.smoove/agent.json` with the URL and a per-run token, and `<Studio>` connects to it unless you pass `agent={false}`. In the preview, a seeking video now holds `renderFrame()` until the right frame lands, so a snapshot shows the video at the requested frame.

- [#44](https://github.com/smoove-dev/smoove/pull/44) [`6aa4d05`](https://github.com/smoove-dev/smoove/commit/6aa4d053bf7ecd8f167e709259800e42b1fdbe5c) Thanks [@shemi](https://github.com/shemi)! - `smoove agent check`: one command that sweeps a composition for what you'd otherwise catch by watching, and names the node, frames, beat and source line of each finding. It lints the project for code that breaks scrubbing, then, in the studio's headless tab, compares jumped-to frames with playback, finds layout children moved by x or y, text cut by an ellipsis or running off the canvas, low contrast against what's really behind the text, colors and fonts outside the declared palette, frozen stretches, and the intents in a composition's checks file. `@smoove/core/testing` gains `runChecks`, `defineChecks` and the intents `appearsBy`, `before`, `staysInFrame` and `keepsMoving`, so a test can hold a composition to the same checks. `@smoove/core` exports `parseColor`, `contrastRatio` and `relativeLuminance`. A studio registry entry takes an optional `checks` import.

- [#43](https://github.com/smoove-dev/smoove/pull/43) [`d2ea504`](https://github.com/smoove-dev/smoove/commit/d2ea504c7e9680da968b531b6f4b54e2ca43bf8c) Thanks [@shemi](https://github.com/shemi)! - Point at things in the studio. Drag a rectangle over the frame, and `smoove agent context` tells the agent what you marked: the frame and its beat, an image of the frame with your rectangle on it, and every node more than 60 percent inside, smallest first, with its name, type, text, box and the file and line that created it. Reading the mark clears it from the stage.

  In development, the Vite plugin tags each node created in a project file with where it was created, so even an unnamed node leads straight to its line. Production builds are untouched.

- [#46](https://github.com/smoove-dev/smoove/pull/46) [`bf5e04f`](https://github.com/smoove-dev/smoove/commit/bf5e04ffb1c27b9176cebd7557f5eb807aeffe2f) Thanks [@shemi](https://github.com/shemi)! - A studio project is now just its compositions. The studio app ships inside `@smoove/studio` and runs from there, so `npm create smoove studio` writes a `compositions/` folder, an empty `smoove.config.ts`, and a `package.json` with every smoove package installed, and studio updates arrive with the package.

  Each composition is a folder under `compositions/` with an `index.ts` that default-exports its registry entry. The studio finds them itself, so there's no `registry.ts` to edit: add a folder and it shows up in the sidebar. A folder without an `index.ts`, or two folders with the same id, is reported by name in the terminal and in the studio.

  `smoove.config.ts` takes `defineConfig({ name, logo, primaryColor, render })`. `render: false` hides the render buttons and the queue and turns the render routes off.

  `npx smoove studio detach` copies the app into the project's `studio/` folder for good, when you want to change the studio itself. The copy keeps finding compositions and reading `smoove.config.ts` through the new `smooveStudio()` Vite plugin (`@smoove/studio/vite`).

  `smoove()` from `@smoove/vite` takes a `root` option, for when the project root isn't Vite's root. In core, `defineChecks()` and `runChecks()` accept a composition with typed props.

  To move an existing studio project over: move `src/compositions/*` to `compositions/`, delete the app files (`src/`, `vite.config.ts`, `react-router.config.ts`, `vitest.config.ts`), add `smoove.config.ts`, and take the scripts, dependencies and `tsconfig.json` from a fresh `npm create smoove studio`. Projects that keep their own app keep working as they are.

- Updated dependencies [[`bf5e04f`](https://github.com/smoove-dev/smoove/commit/bf5e04ffb1c27b9176cebd7557f5eb807aeffe2f), [`a5ef1f7`](https://github.com/smoove-dev/smoove/commit/a5ef1f7687310f6047cd5c8a14073c0315a69bfc), [`6aa4d05`](https://github.com/smoove-dev/smoove/commit/6aa4d053bf7ecd8f167e709259800e42b1fdbe5c), [`c5bb99c`](https://github.com/smoove-dev/smoove/commit/c5bb99ce9abc55596d08d657ab4667396d34e15c), [`9d6ce76`](https://github.com/smoove-dev/smoove/commit/9d6ce7651ebb4d8470643f9c9bcec4773b2a14ab), [`d2ea504`](https://github.com/smoove-dev/smoove/commit/d2ea504c7e9680da968b531b6f4b54e2ca43bf8c), [`c7325ad`](https://github.com/smoove-dev/smoove/commit/c7325ad40c0241a5e82be49508aa5f83073074f2)]:
  - @smoove/agent@0.5.0

## 0.4.2

## 0.4.1

## 0.4.0

## 0.3.6

## 0.3.5

## 0.3.4

## 0.3.3

## 0.3.2

## 0.3.1

## 0.3.0

## 0.2.0

## 0.1.8

## 0.1.7
