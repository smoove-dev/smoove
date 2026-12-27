---
"@smoove/renderer": patch
"@smoove/media": patch
"@smoove/core": patch
---

A server render no longer waits forever for a `Video` or `Audio` on a server that can't be reached. After four failed requests in a row, the frame or the export throws an error that names the URL. A file the server refuses, such as a 404, fails on the first request.

This also covers a server that goes away in the middle of a render. The frame that needs the missing data throws, and renders again once the server is back.

A `Video` whose seek fails now fails the frame. Before, the error was only logged and the frame showed an older picture. This includes custom video sources: when `seek()` rejects, `renderFrame()` rejects with the same error.

An `Audio` with `introspect` on is not covered yet: analyzing its file still retries without a limit.
