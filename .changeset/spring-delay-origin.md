---
"@smoove/core": patch
"@smoove/lottie": patch
"@smoove/media": patch
"@smoove/transitions": patch
---

`spring`, `measureSpring` and `defaultSpringConfig` are now in `@smoove/core`, next to `interpolate`. `@smoove/transitions` still exports them, so your imports keep working.

`spring` takes a `delay` in frames. It holds its first value until then, which makes a stagger one number:

```ts
const s = spring({ frame, fps, delay: i * 5 });
```

Every node takes an `origin`: the point it scales and rotates around, like `transform-origin` in CSS. Pass a side or corner, or a pair in pixels or percent. It never changes where a `Flex` or `Block` places the node, and it follows the node's size.

```ts
const card = new Block({ width: 320, height: 200, origin: "center" });
card.scale({ x: s, y: s });
```

A reversed `spring` now also holds its first value on frames before 0.
