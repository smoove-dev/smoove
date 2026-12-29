---
"@smoove/renderer": patch
"@smoove/core": patch
---

An image server that accepts a request and then goes silent no longer holds a server render. The request now fails after 30 seconds without any data. As before, an image that fails to load is logged and left out of the frame. A slow server that keeps sending still works.

Aborting a render now ends its open image requests too. When you render the same composition again, those images are loaded again. If another render of the same composition is still running, its images stay. Destroying an image ends its request as well.

When a server answers a video, sound or image request with an error, the message now shows only the status code, without the text the server sent with it.

In a server render, a custom image `loader` now receives a `signal` in its second argument, so it can end its own request when the render is aborted.
