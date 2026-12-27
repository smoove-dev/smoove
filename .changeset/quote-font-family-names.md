---
"@smoove/core": patch
---

`Text` now loads and measures a plain `fontFamily` with a word that starts with a digit, such as `Source Sans 3`. The browser rejected the unquoted name, so the text kept the width of a fallback font.
