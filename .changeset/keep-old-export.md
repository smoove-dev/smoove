---
"@smoove/renderer": patch
---

`renderComposition` no longer empties an existing file when the export fails or is aborted. It writes to a temporary file in the same folder and moves it to `output` once the video is complete.

Aborting after the last frame now rejects too, as long as the file isn't in place yet. Before, the render finished as if nothing had happened.
