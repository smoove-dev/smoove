---
"@smoove/core": minor
"@smoove/media": minor
"@smoove/player": minor
"@smoove/studio": patch
---

Breaking: `play()` and `autoplay` now wait for every `Image` and `Video` in the composition, not only for fonts. Playback used to start, and could end, before the pictures arrived. The first frame stays visible during the wait, and a file that fails doesn't hold it up.

One file can hold playback for at most 10 seconds. This also applies to fonts, which used to hide the video for as long as they took. Change the limit with `maxWaitInSeconds`, or don't wait for one image or video:

```ts
new Composition({ id: "intro", fps: 30, durationInFrames: 180, maxWaitInSeconds: 3 });
new Image({ src: "/texture.jpg", waitForLoad: false });
```

The player now sends `waiting` when it starts to load files and `canplay` when it is ready, and has `state.buffering` for custom controls. Pressing play again during the wait cancels the start. `state.playPending` and `comp.isPlayPending` say when that is possible.

`comp.registerAsset()` takes options: `label`, `hidesScene` and `maxWaitInSeconds`. It returns a promise that gives `false` when the wait ran out. `comp.whenReady()` now also resolves when the composition is destroyed.

A large image no longer drops a frame when it first appears during playback.
