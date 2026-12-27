---
"@smoove/renderer": minor
"@smoove/media": minor
"@smoove/core": patch
---

A server render no longer retries forever when a `Video` or `Audio` is on a server that can't be reached. After four failed requests in a row that bring no data, the frame or the export throws an error that names the file. A connection that drops now and then is fine as long as data keeps coming. A file the server refuses, such as a 404, fails on the first request. A server that accepts the connection and then never answers can still hold a render for a long time.

This also covers a server that goes away in the middle of a render. Once the server is back, the same composition renders again. A video that failed to load is loaded again on the next frame that shows it.

**Breaking:** in a server render, a `Video` whose seek fails now fails the frame. Before, the error was only logged and the frame kept an older picture. This includes custom video sources: when `seek()` rejects, `renderFrame()` rejects with the same error. An export that used to finish with wrong frames can throw now. To keep the old behavior in a custom source, catch the error in its `seek()` and resolve.

Errors about a file on a server leave out the password and the query string of its URL.

An `Audio` with `introspect` on is not covered yet: analyzing its file still retries without a limit.
