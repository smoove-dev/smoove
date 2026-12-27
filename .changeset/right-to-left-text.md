---
"@smoove/core": patch
---

`Text` takes a `direction`. Set it to `"rtl"` and a line that mixes Hebrew or Arabic with English puts its words in the right order, starts at the right side of its box, and types itself out in reading order.

```ts
new Text({ text: "שלום world", direction: "rtl", width: 600, fontSize: 40 });
```

Highlights, the typewriter and its cursor now land on the right letters in any text with Hebrew or Arabic in it, with or without `direction`. `letterSpacing` no longer reverses Hebrew or pulls joined Arabic letters apart. Text that only reads left to right renders as before.
