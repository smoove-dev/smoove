---
"@smoove/core": minor
---

**Breaking:** a root `Flex` or `Block` with a `width` or `height` of `0` or `"0%"` is now that size. A root is one added straight to a `Sequence`, `Clip` or `Group`. It used to size to its content instead, so a box growing from 0 showed at full size on its first frame. Negative sizes changed the same way and now count as 0.

If you passed `0` to size a root to its content, leave the size out or pass `"auto"`:

```ts
new Flex({ width: 0 }); // before: as wide as its content. Now: 0 wide
new Flex({ width: "auto" }); // as wide as its content
```

A `Flex` or `Block` inside another one already worked this way.
