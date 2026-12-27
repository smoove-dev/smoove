---
"@smoove/core": patch
---

`Block` takes `overflow: "hidden"`, which cuts its children to the box, rounded corners included:

```ts
const card = new Block({ width: 400, height: 300, cornerRadius: 24, overflow: "hidden" });
card.add(photo);
```

The cut follows the inside of the border, as in CSS, and the Block's own shadow and border stay whole. The default is `"visible"`, so existing Blocks draw as before.

The layout checks behind `smoove agent check` judge only the part of a photo or text that such a Block shows, so a clipped photo no longer warns about running off the canvas.
