---
"@smoove/core": patch
"@smoove/media": patch
---

Destroying a `Video` while its file loads, or during a seek, no longer makes a server render wait forever. The frame finishes without the video, and later frames render.

Related fixes:

- Suspending the composition while a video loads no longer makes a render wait, and a render of a suspended composition no longer opens the video again.
- Destroying an `Audio` that uses `introspect` stops its download. When its server can't be reached, the frame no longer waits, and the requests end. `buildEnvelope` takes a `signal`: aborting it stops the download and rejects, also when the server never answers.
- A `play()` that waits for assets no longer starts the clock after the composition was destroyed.
- Destroying or suspending media while it loads no longer logs a failed load.
