---
"@smoove/core": patch
"@smoove/media": patch
"@smoove/renderer": patch
---

`Flex` and `Block` skip their layout on frames where nothing it depends on changed. Text is no longer measured again while a slide holds still, fades, scales, moves as a whole or types itself out. Compositions come out the same, and there is nothing to turn on.

If you wrote a node with its own `_kmMeasure`, its layout still runs every frame. Say what the size depends on and it can be skipped too:

```ts
class Badge extends Konva.Group implements KMLayoutNode {
  // ...
  _kmLayoutInputs(note: (value: unknown) => void) {
    note(this.label);
  }
}
```
