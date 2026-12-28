---
"@smoove/agent": patch
---

`smoove render` no longer loses the file that was already at the output path when the download of the finished video breaks off. The video goes to a hidden temporary file in the same folder and replaces the old file once it is complete, so the disk needs room for both. If the download fails, the temporary file is removed and the error says that the download broke off.

If the folder isn't writable but the existing file is, the video is still written straight into that file, and a failure can damage it.
