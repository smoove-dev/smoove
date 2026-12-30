---
"@smoove/player": patch
---

Text in `<smoove-player>` no longer changes with the page's CSS. In Chrome, `letter-spacing` or `word-spacing` on the page made text wider than smoove had measured, so highlights ended early, lines ran past their box, and centered text was off.

`font-feature-settings`, `font-variation-settings`, and `font-variant` no longer reach the composition either. Neither does `direction`: text you draw yourself in a `sceneFunc` now starts left to right on a right-to-left page too, as it does in a render. Set `ctx.direction` there if you want the other way.

Your own overlay, the controls, and the captions still follow the page.
