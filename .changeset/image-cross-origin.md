---
"@smoove/core": patch
"@smoove/effects": patch
"@smoove/transitions": patch
"@smoove/studio": patch
---

`Image` takes a `crossOrigin` option: `"anonymous"` (the default, as before), `"use-credentials"` or `null`. With `null`, an image shows even when its host sends no `Access-Control-Allow-Origin` header.

```ts
new Image({ width: 320, height: 200, src: "https://images.example.com/card.png", crossOrigin: null });
```

`null` taints the canvas, so the browser won't let the page read its pixels. Effects that need them are skipped with an error in the console, shader transitions fall back to `fade()`, and `toDataURL()` on a captured frame throws. A mark drawn in the studio still reaches your agent, with a placeholder picture, and `smoove agent check` warns with `layout/contrast-unchecked` about each text whose contrast it could not check. Playback keeps going, and effects on other nodes are not affected. Server rendering ignores the option.

A custom image loader receives `{ crossOrigin }` as a second argument when the option is set. Loaders that take only `src` work unchanged.
