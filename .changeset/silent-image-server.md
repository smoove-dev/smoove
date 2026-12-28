---
"@smoove/renderer": patch
"@smoove/core": patch
---

An image server that accepts a request and then goes silent no longer holds a server render. The request now fails after 30 seconds without any data. As before, an image that fails to load is logged and left out of the frame. A slow server that keeps sending still works.

Aborting a render now ends its open image requests too. When you render the same composition again, those images are loaded again.

In a server render, a custom image `loader` now receives a `signal` in its second argument, so it can end its own request when the render is aborted.
