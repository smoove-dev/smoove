---
"@smoove/core": patch
---

A shape without a width and height in a `Flex` or `Block` no longer changes size or position when it is laid out again. Layout wrote the size it computed onto the shape, for example onto a circle's `radius`, and the next layout took that as the shape's own size. A frame could then look different when you played to it and when you jumped to it.

`Arc` and `RegularPolygon` were hit hardest: they were drawn too small, and shrank further each time they were laid out. They now keep exactly the radius you gave them unless the layout resizes them, also while an `Arc`'s `angle` is animated. One that grows gets a radius of at most half its box, or its own radius if that is larger.

A column now makes room in its first layout for a round shape it grows or shrinks, at the width the shape is drawn at. Before, that took a second layout.

`width()` and `height()` of an `Arc` or `RegularPolygon` without a set size return twice its radius, which can be more than the space it takes in the layout. Use `measure()` for the bounds it is drawn in.
