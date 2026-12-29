---
"@smoove/core": patch
"@smoove/media": patch
"@smoove/code": patch
"@smoove/lottie": patch
"@smoove/transitions": patch
"@smoove/vite": patch
---

Smaller browser bundles: smoove now imports Konva's core and only the shapes your
app uses, instead of all of Konva. A small app that imports only `@smoove/core`
went from 83 KB to 60 KB, minified and gzipped, and the starter template from
97 KB to 80 KB.

Importing `konva` yourself still works and gives you the same Konva that smoove
uses, but it adds all of Konva to your bundle. Import it if you use
`Konva.Filters`, `Konva.Transformer`, `window.Konva`, or create nodes from JSON.
Until now those could work without the import, because smoove brought all of Konva
with it.
