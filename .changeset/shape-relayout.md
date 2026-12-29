---
"@smoove/core": patch
---

A shape without a width and height in a `Flex` or `Block` no longer changes size or position when it is laid out again. Layout wrote the size it computed onto the shape, for example onto a circle's `radius`, and the next layout took that as the shape's own size. A frame could then look different when you played to it and when you jumped to it.

`Arc` and `RegularPolygon` were hit hardest: they were drawn too small, and shrank further each time they were laid out. They now keep the size you gave them unless the layout resizes them.
