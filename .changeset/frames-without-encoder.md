---
"@smoove/renderer": minor
"@smoove/core": patch
"@smoove/media": patch
---

`renderFrames` and `renderStill` no longer need the video encoder. `@smoove/renderer` now installs and renders frames on Node 20 and on Alpine, where `node-av` has no build. The encoder loads the first time you write a video, decode a `Video`, or analyze compressed audio. If it can't load, the error says what is missing.

`@mediabunny/server`, which brings `node-av`, is now an optional dependency. Package managers install it by default, so nothing changes unless you leave optional dependencies out.

**Breaking:** `setupServerRendering()` and `@smoove/renderer/register` no longer make Mediabunny ready for your own code. If you decode or encode with Mediabunny directly in Node, await `registerServerMedia()` first. It now returns a promise.

```ts
import { registerServerMedia } from "@smoove/renderer";

await registerServerMedia();
```

A frame that shows a `Video` that fails to load now throws. Before, the render waited forever.
