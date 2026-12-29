---
"@smoove/renderer": patch
---

Aborting a render now also stops the video decoding it started. Before, every aborted seek kept decoding dozens of frames that nobody needed, so a server that aborted many renders in a row got slower and used more and more memory. The same goes for a video that is destroyed in the middle of a seek.
