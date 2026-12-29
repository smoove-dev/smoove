---
"@smoove/core": patch
---

In a server render, the first frame that shows an `Image` without a size is laid out with the size of the loaded image. Before, a neighbour in the same `Flex` or `Block` could be drawn on top of it in that frame. Text in a `Font` that is still loading is laid out again too.
