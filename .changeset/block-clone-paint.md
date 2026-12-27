---
"@smoove/core": patch
---

`block.clone()` paints its own background and border. The clone used to draw the original's border, and changes to the clone's background stayed hidden. `removeChildren()` and `destroyChildren()` on a `Block` keep its background and border too.
