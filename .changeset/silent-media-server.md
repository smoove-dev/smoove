---
"@smoove/renderer": patch
"@smoove/studio": patch
---

A media server that accepts a request and then goes silent no longer holds a render for many minutes. A request now fails after 30 seconds without any data, and after four failed requests in a row the render fails with an error that names the file. A slow server that keeps sending still works.

Aborting a render now takes effect at once, also while a frame waits for its media, and it ends the running video and audio requests. In the studio, canceling a render lets the next one in the queue start.

`renderStill` takes a `signal` too.
