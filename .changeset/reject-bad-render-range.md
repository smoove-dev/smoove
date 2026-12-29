---
"@smoove/renderer": minor
"@smoove/studio": patch
---

`renderComposition`, `renderFrames` and `renderToStream` now check `range` before the first frame. A range that runs backwards used to report success and replace the file at `output` with an empty video. Now it throws an error that says what is wrong, and the old file stays as it was.

**Breaking:** both ends of `range` must be whole numbers from 0 to `durationInFrames - 1`. A range that went past either end used to repeat the first or last frame, and a fractional one gave a wrong frame count. Both throw now. If you passed `durationInFrames` as `to`, pass `durationInFrames - 1`.

The studio's render dialog keeps a loop region inside the composition, so marking "out" on the last frame still renders.
