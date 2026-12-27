---
"@smoove/core": patch
---

`Flex` and `Block` take a `direction`. Set it to `"rtl"` and rows start at the right, and a column's `flex-start` and `flex-end` swap sides. Every `Flex`, `Block` and `Text` inside inherits it, unless it sets its own.

```ts
const row = new Flex({ width: 600, direction: "rtl", gap: 16 });
row.add(icon, new Text({ text: "שלום world!", fontSize: 32 }));
```

Padding, margins, borders and corner radii keep the side they name. The default is `"ltr"`, and left-to-right layouts come out the same as before.
