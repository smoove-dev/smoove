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

`config.overshootClamping` now works. It was accepted and ignored before. With `true`, a `spring` or `springTiming` stops at its target the first time it gets there. It also settles sooner, so a `springTiming` that sets it without a `durationInFrames` makes a shorter transition than before.

A reversed `spring` now also holds its first value on frames before 0. A `durationInFrames` of 0 jumps to the end value.

`spring` now throws an error that names the option when it can't work with a value. A `durationRestThreshold` of 0 with `reverse` or `durationInFrames` used to hang. A `frame` of `NaN`, and a `durationInFrames` that is negative, `NaN` or infinite, used to return a number.
