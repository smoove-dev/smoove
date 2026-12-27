---
"@smoove/renderer": minor
"@smoove/cli": patch
"@smoove/core": patch
"@smoove/media": patch
---

`renderFrames` and `renderStill` no longer need the video encoder. `@smoove/renderer` now installs and renders frames on Node 20 and on Alpine, where `node-av` has no build. The encoder loads the first time you write a video, decode a `Video`, or analyze compressed audio. If it can't load, the error says what is missing.

`@mediabunny/server`, which brings `node-av`, is now an optional dependency. Package managers install it by default, so nothing changes unless you leave optional dependencies out.

`@smoove/cli` treats the encoder the same way, so it also installs on Node 20. Its image and file info commands work there. Mapping the audio of a WAV file works there too. The commands that decode video or compressed audio give an error that says what is missing.

**Breaking:** `setupServerRendering()` and `@smoove/renderer/register` no longer make Mediabunny ready for your own code. If you decode or encode with Mediabunny directly in Node, await `registerServerMedia()` first. It now returns a promise. A custom video source that uses Mediabunny should await it in its `load()`.

```ts
import { registerServerMedia } from "@smoove/renderer";

await registerServerMedia();
```

A frame that shows a `Video` that fails to load now throws, also with a custom source or when you call `comp.renderFrame()` yourself. Before, the render waited forever. Frames without the video still render afterwards. A video on a server that can't be reached is still retried without a limit.
