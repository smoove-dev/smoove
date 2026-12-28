---
"@smoove/media": patch
---

Destroying a `Video` while its file loads, or during a seek, no longer makes a server render wait forever. The frame finishes without the video, and later frames render.

The same goes for two related cases: suspending the composition while a video loads, and destroying an `Audio` that uses `introspect` when its server can't be reached.
