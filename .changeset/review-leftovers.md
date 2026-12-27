---
"@smoove/core": patch
"@smoove/renderer": patch
---

Changing the `weight`, `style`, `stretch`, `unicodeRange` or `family` of a `FontFace` that is already loaded lays out the text again. Since 0.7.0 the old layout stayed.

A font loader set with `setDefaultFontLoader` may return nothing. `font.load()` threw an error before.

`renderComposition` no longer locks out the group of an existing file when you aren't in that group and it has other permissions than everyone else, such as with mode 640. The finished video is then copied into the file instead of replacing it. If the process is killed during the copy, or if the copy fails and the file can't be replaced either, the file is left incomplete. The whole video is then in the hidden `.smoove-<id>.tmp` file next to it.

When a finished video can't be put in place, the error only says that the old file may be damaged if it was opened.

Errors about a video or sound that can't be read no longer show passwords and query strings from addresses that don't start with `http`, such as `rtsp://` or `//host/clip.mp4`. The log line for an `Audio` with `introspect` on still shows the whole address. For a URL that isn't valid, the error now says which one it is.
