---
"@smoove/core": patch
---

Font names with a word that starts with a digit now work in the browser. The browser rejected these names because they went in without quotes.

- `Text` loads and measures a plain `fontFamily` such as `Source Sans 3`. It used to keep the width of a fallback font.
- `Text` and `TextPath` measure and draw one-word names such as `8bit` in the right font, including from a `Font` node.

Text in these fonts can change width, so lines may wrap differently and anything placed around the text can move.
