---
"@smoove/player": patch
"@smoove/media": patch
---

`<smoove-player>` can play a list of compositions. Give it functions that each build one:

```ts
player.playlist = [() => createIntro(), () => createStory(), () => createOutro()];
```

The next composition is built, loaded and drawn while the current one plays, so the switch shows no empty frame. Volume, mute, speed and fullscreen carry over. Move with `next()`, `previous()` and `goTo(index)`, with the new buttons in the default bar, or with Shift+N and Shift+P. `loop` repeats the list, `no-auto-advance` stops after each composition, and `prepare-ahead` sets how many to prepare.

New events are `itemchange` and `itemended`. `player.state` has `index` and `count`, and `error` has the `index` of the composition that failed.

Destroying a composition now also closes its audio context. A page that kept creating compositions with sound used to leave every one of them open.
