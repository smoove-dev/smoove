---
"@smoove/core": patch
---

A `Text` with a `typewriter` no longer cuts off the bottoms of letters such as "g", "j" and "y". Once the typing ends, the text looks the same as one without a `typewriter`. While it types, letters are drawn at their full height, also with a small `lineHeight`, and nothing of the lines still to come shows.

With `durationInFrames` and `fade`, a word or letter now fades in from nothing on the frame where it appears. Before, its fade had already been running for a while, so it popped in partly visible. Words and letters still appear on the same frames as before.
