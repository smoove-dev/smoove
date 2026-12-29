---
"@smoove/renderer": patch
"@smoove/core": patch
"@smoove/media": patch
---

Aborting a render no longer breaks other renders of the same composition that show a video. They used to fail with "render aborted" too. Now the video requests stay open until the last of those renders ends. A render that starts right after the abort works as well.

A render also no longer waits for the videos and images of another render that was aborted, unless it shows them itself.

A `renderFrames` generator that you started and then dropped no longer keeps its composition in memory through the `signal` you passed. It stops counting as a running render once it is garbage collected.
