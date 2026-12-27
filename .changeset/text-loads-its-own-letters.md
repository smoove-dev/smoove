---
"@smoove/core": patch
---

A `Text` with a bare `fontFamily` now loads the font files its own letters need. Google Fonts splits a family into one file per alphabet, and `Text` only asked for the file that covers a space, so Hebrew or Cyrillic could be measured against a fallback font and keep the wrong width. `setText()` asks again when it brings in new letters, and the text re-measures once they load.

```ts
const title = new Text({ text: "Hello", fontFamily: "Heebo", fontSize: 80 });
title.setText("שלום");
```
