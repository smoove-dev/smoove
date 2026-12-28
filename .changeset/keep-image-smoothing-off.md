---
"@smoove/player": patch
"@smoove/studio": patch
---

`<smoove-player>` keeps `imageSmoothingEnabled: false` on the scene that is showing when it mounts or is resized. Scaled images in that scene were drawn blurred. The snapshots and contact sheets that `smoove agent` takes from the studio had the same problem.
