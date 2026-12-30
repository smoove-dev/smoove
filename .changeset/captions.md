---
"@smoove/core": patch
"@smoove/player": patch
"@smoove/cli": patch
---

Compositions can have a transcript and captions, and `<smoove-player>` presents them. The transcript is there for screen readers at any time. Captions show over the video when the viewer turns them on.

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
