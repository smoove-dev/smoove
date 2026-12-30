---
"@smoove/cli": patch
"create-smoove": patch
---

New projects have a transcript from the start, so a screen reader can read them in `<smoove-player>` and `smoove agent check` doesn't warn with `a11y/no-transcript`.

The starter composition and the ones `smoove new` writes follow their props:

```ts
transcript: ({ props }) => props.title,
```

A composition made with `smoove new --template recut` takes its transcript from the words in `transcripts/` that the cut keeps. When you change `cuts.json`, the transcript changes with it.
