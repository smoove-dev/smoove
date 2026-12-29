---
"@smoove/core": patch
---

`Text`: a typewriter wraps its text once instead of on every frame, and a fade
no longer copies the whole text for each fading letter. Fading words are drawn
from the lines the text already holds, so typing costs about as much as plain
text, and a finished typewriter does nothing until something changes.

A highlight's `progress` now sweeps by width instead of jumping from letter to
letter. It fills one line after the other, and runs from the right in
right-to-left text:

```ts
new Text({
  text: "Soft fabric, solid stitching.",
  highlights: [{ start: 0, end: 11, background: "#f0c000", progress: 0.37 }],
});
```

`progress` outside 0 to 1 counts as the nearest of the two.
