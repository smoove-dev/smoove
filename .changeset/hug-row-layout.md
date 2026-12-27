---
"@smoove/core": patch
---

Three layout fixes for `Flex` and `Block`:

- A short `Text` in a row stays on one line. Its width could be rounded down to a pixel less than it needed, which pushed the last word onto a second line. Boxes that hug a label can come out one pixel wider.
- A `row-reverse` or `column-reverse` container with no size of its own hugs its children. Its width or height used to be `NaN`.
- `alignItems: "flex-end"` in a `Block` that hugs its height accounts for `borderSize`. The child used to sit too low by the width of the border.

```ts
const row = new Flex({ flexDirection: "row-reverse", gap: 10 });
row.add(new Text({ text: "Hello world", fontSize: 16 }));
```
