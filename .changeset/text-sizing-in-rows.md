---
"@smoove/core": patch
---

Text in a row lands where `alignItems` puts it. With `center` or `flex-end` it could sit too high, because the row took the text to be taller than it is.

A row without a height is now as tall as text in it that wraps. It was one line tall before. A row with a height but no width no longer wraps its text at that height, so a label in a `Block` with only a `height` stays on one line. If a long text in such a row relied on that wrapping, give it a `width` or `maxWidth`.

`setText` on a `Text` outside a `Flex` or `Block` fits the box to the new text. Longer text used to wrap in the old box.

That also moves a `Text` outside a layout with `align: "center"` or `align: "right"` and no `width`: its lines are aligned in the new box, which still starts at the same `x`. To keep them centred or right-aligned in one place while the text changes, set a `width`.
