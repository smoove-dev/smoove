---
"@smoove/core": patch
---

`Block` takes `overflow: "hidden"`, which cuts its children to the box, rounded corners included:

```ts
const card = new Block({ width: 400, height: 300, cornerRadius: 24, overflow: "hidden" });
card.add(photo);
```

The cut follows the inside of the border, as in CSS, and the Block's own shadow and border stay whole. The default is `"visible"`, so existing Blocks draw as before.
