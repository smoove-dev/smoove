---
"@smoove/player": minor
"@smoove/vite": minor
---

Breaking: `frameupdate` and `fullscreenchange` no longer bubble or cross shadow roots. Listen for them on the player itself:

```ts
player.addEventListener("frameupdate", (e) => draw(e.detail.frame));
```

The player now sends one `fullscreenchange` when it enters or leaves fullscreen. It used to send dozens, and also sent them when something else on the page went fullscreen. Inside a shadow root, `isFullscreen()` is now right and the fullscreen button can leave fullscreen.

The script-tag player leaves the page's own `window.Konva` alone. Its copy is at `window.SmooveKonva`, and it sets `window.Konva` only when the page has none. Compositions built with `?comp-url` now read `window.SmooveKonva` first, and still work with older players. A composition built with an older version has to be rebuilt only if it runs on a page with its own Konva.

The player now has `role="group"`, unless you set a role, so screen readers announce its `aria-label`. A player with `aria-hidden="true"` is no longer a tab stop.
