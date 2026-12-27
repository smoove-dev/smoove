---
"@smoove/core": patch
---

Two fixes for `Flex` and `Block`:

- A `Flex` or `Block` added straight to a `Sequence`, `Clip` or `Group` takes `0` and `"0%"` as a real size. It used to hug its content instead, so a box growing from 0 showed at full size on its first frame. A negative size counts as 0. To hug the content, leave the size out or pass `"auto"`.
- `block.clone()` paints its own background and border. The clone used to draw the original's border, and changes to the clone's background stayed hidden.

```ts
const panel = new Block({ height: 200, overflow: "hidden" });
seq.register((frame) => panel.width(frame * 10)); // nothing at frame 0
```
