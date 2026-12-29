---
"@smoove/renderer": patch
"@smoove/media": patch
---

A video or sound that is destroyed, or whose render is aborted, while its local file is still opening now closes that file. This includes the loudness analysis of an `Audio` with `introspect`. Before, the file stayed open, so a render server that runs for a long time could run out of file handles.
