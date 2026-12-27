---
"@smoove/renderer": patch
---

`renderComposition` no longer empties an existing file when the export fails or is aborted. It writes to a hidden temporary file in the same folder and moves it to `output` once the video is complete, so the disk needs room for both. If the folder isn't writable, it writes straight into the existing file, as before, and a failure while writing can still damage that file.

A disk that fills up during an export now gives an error. On Linux it could leave a cut-off video and report success.

Aborting after the last frame now rejects too, as long as the video isn't finished yet. This also applies to `renderToStream`, where the reader gets an error. Before, the render finished as if nothing had happened.

An `output` that is a folder, a pipe or a name that is too long is now rejected before the first frame.
