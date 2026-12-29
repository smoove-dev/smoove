---
"@smoove/core": minor
"@smoove/media": minor
"@smoove/code": minor
"@smoove/lottie": minor
"@smoove/transitions": minor
"@smoove/vite": minor
---

Breaking: smoove no longer brings all of Konva with it. It imports Konva's core and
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
