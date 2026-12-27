---
"@smoove/core": patch
---

A child with a percentage size works in a `Flex` or `Block` that hugs its content. The container used to get a width or height of `NaN`, and the child was 0 wide.

```ts
const row = new Flex({ height: 100 }); // no width, so it hugs
row.add(new Block({ width: "50%", height: 40 }));
row.add(new Block({ width: 60, height: 60 }));
row.width(); // 60, and the first child is 30 wide
```

Sizes now follow CSS. The container is sized first, with the child counted at its content size, and a percentage width is then a share of the result. A percentage height counts as `"auto"` unless something other than the content sets the container's height. An image with a percentage on one side keeps its ratio.
