# Player — `<smoove-player>`

A framework-agnostic web component (Lit) that plays a `Composition` like an
HTML5 `<video>`: letterbox-scales to its box, and exposes a Remotion-style
imperative + event API. Works from plain HTML, React, Vue, Svelte, anything.

Always put a composition on a page with the player. Don't mount it yourself with
`setContainer` or `container`: that draws at full size however small it is shown,
and misses new playback features. If the player lacks something, build on its
methods, events, `player.state` signals, or your own controls inside it. A
control finds its player with `getPlayerApi(el)`.

## Set it up

Import once to register the elements, then opt into the default styling
(the player is **headless** — no visible chrome — without it):

```ts
import "@smoove/player";            // registers <smoove-player> + controls
import "@smoove/player/styles.css"; // opt-in default styling
```

Give the element a size — it does not size itself to the composition:

```html
<smoove-player controls loop style="width: 640px; aspect-ratio: 16/9"></smoove-player>
```

Give every video an `aria-label`. For decoration, use `aria-hidden="true"` and
leave `controls` off:

```html
<smoove-player src="/intro.js" controls aria-label="Meet smoove, a short intro"></smoove-player>
<smoove-player src="/background.js" autoplay loop aria-hidden="true"></smoove-player>
```

Text on the canvas can't be read by a screen reader. Write the words in the
composition, and the player offers them: `transcript` for what the video says and
shows, `captions` for speech, with frames as keys.

```ts
new Composition({
  id: "intro", fps: 30, durationInFrames: 180,
  transcript: "Meet smoove. Make videos with code.",
  captions: { 0: "Meet smoove", 60: "Make videos with code", 120: "" },
});
```

- Without a `transcript`, the captions are the transcript. `transcript: ""` says
  there is nothing to read.
- Captions start hidden. The default bar has a button, `c` toggles them, and the
  `captions` attribute shows them from the start.
- Don't use `captions` when the video draws the spoken words itself.
- `announce-captions` has a screen reader read captions during playback. Use it
  only for a video without speech.
- Either field can be a function of `{ props, fps, durationInFrames }`, async or
  not. The player runs it when the composition comes on screen and after new
  props. `await comp.warmUp()` runs it earlier. Exports never run it.
- For your own display, listen to `captionchange` on the player and leave the
  `captions` attribute off.

## Hand it a composition (two ways)

**Imperatively — set the `composition` property.** It's an object, so it must
be a JS *property*, never an HTML attribute:

```ts
document.querySelector("smoove-player").composition = comp;
```

**Declaratively — point `src` at a module.** Like `<video src>`, the player
`import()`s the URL and resolves its default export (a `Composition`, or a
sync/async factory returning one, or `{ default: Composition }`):

```html
<smoove-player src="/orbit.js" controls loop></smoove-player>
```

`src` does a dynamic `import()`, which **executes arbitrary code** — only load
URLs you trust and allow the origin in your CSP `script-src`. An imperatively
assigned `composition` wins over `src`.

## Play several in a row

Set `playlist`, a JS property, to functions that each build a composition. The
player prepares the next one while the current one plays, so the switch shows no
empty frame. Don't swap `composition` in an `ended` listener for this: that can
show an empty frame and loses the viewer's mute.

```ts
player.playlist = [() => createIntro(), () => createStory(data), () => createOutro()];
player.addEventListener("itemchange", (e) => highlight(e.detail.index));
```

- Return a **new** composition on every call, never a shared one: the player
  destroys it after leaving it. Module URLs and live compositions also work as
  entries, and stay in memory.
- Move with `next()`, `previous()` and `goTo(index)`. `loop` repeats the list,
  `no-auto-advance` stops after each one, `prepare-ahead` (default 1) sets how
  many to prepare.
- `itemended` fires after each one, `ended` only after the last. A failed one is
  skipped and sends `error` with `index`.
- To add or remove entries, set `playlist` again with the same function
  references. The current one then plays on.
- Setting `composition` or `src` ends the list.

## Controls, API, events

- **Default controls:** add the `controls` attribute. To customize, nest
  `<smoove-player-controls>` / `<smoove-player-overlay>` children (light DOM,
  so restyle with plain selectors like `.smoove-player__btn`).
- **Attributes:** `src`, `controls`, `loop`, `autoplay`, `muted`, `volume`,
  `playbackrate`, `initialframe`, `max-pixel-ratio`, `no-click-to-play`,
  `no-space-key`, `no-keyboard`, `double-click-fullscreen`, `no-auto-advance`,
  `prepare-ahead`, `captions`, `announce-captions`.
- **Methods:** `play`, `pause`, `toggle`, `stop`, `seekTo(frame)`,
  `stepBy(delta)`, `getCurrentFrame`, `isPlaying`, `setProps(props)`,
  `next`, `previous`, `goTo(index)`, `setCaptionsVisible(bool)`, `toggleCaptions`, volume/mute, loop, playback-rate, and fullscreen controls, `getScale`.
- **Events** (`CustomEvent`): `waiting`, `canplay`, `play`, `pause`, `ended`, `seeked`,
  `itemchange`, `itemended`, `frameupdate`, `timeupdate` (throttled), `captionchange`, `ratechange`, `volumechange`,
  `mutechange`, `fullscreenchange`, `scalechange`, `loadstart`, `loaded`,
  `error`. A `loading` attribute reflects while a `src` import is in flight.
  They bubble, except `frameupdate`, `captionchange`, `fullscreenchange`,
  `waiting` and `canplay`: listen for those on the player itself. In a `fullscreenchange` listener call
  `player.isFullscreen()`, because the browser's own event has no `detail`.

- **Loading:** `play()` and `autoplay` wait for fonts, images and videos,
  and up to 5 seconds for captions that a function loads. Show a
  spinner on `waiting` and hide it on `canplay`, which fires at least once per
  composition. Add the listeners before setting `composition`. For custom
  controls, `state.buffering` says files are loading and `state.playPending` says
  `play()` waits for them; `toggle()` cancels that start. Change the longest wait
  with `maxWaitInSeconds` on the `Composition`.

Push new composition props live with `player.setProps({...})` — it re-renders
the current frame automatically.

## React usage

Set `composition` as a property via a ref (JSX attributes become HTML
attributes, which won't work for an object), and register the element on the
client only:

```tsx
import { useEffect, useRef } from "react";
import "@smoove/player";
import "@smoove/player/styles.css";
import comp from "./orbit"; // a Composition

export function Player() {
  const ref = useRef<HTMLElement & { composition?: unknown }>(null);
  useEffect(() => { if (ref.current) ref.current.composition = comp; }, []);
  return <smoove-player ref={ref} controls loop style={{ width: 640, aspectRatio: "16/9" }} />;
}
```

## No bundler? Use the CDN build

A self-contained ESM bundle registers every element and exposes
`window.Smoove` (it bundles Konva + the core authoring API, so author the comp
inline):

```html
<script type="module" src="https://cdn.jsdelivr.net/npm/@smoove/player/dist/player.global.js"></script>
```

The page's own `window.Konva` is left alone. The player's copy is at
`window.SmooveKonva`.

Same file ships via the `@smoove/player/standalone` export and on unpkg. It is
ESM-only (`type="module"`), because core uses top-level await.

## Backdrop / background players

The player right-sizes its backing canvas to `displayed size × devicePixelRatio`
(capped at the device ratio), so a small player is cheap automatically. But a
**full-page backdrop** player (hero background, ambient loop behind content) at
retina density rasterizes millions of pixels per frame for a surface that is
dim, masked, or behind content — and a `max(100vw,100vh)` cover-square renders
mostly offscreen pixels on phones. Cap it:

```html
<smoove-player src="/bg.js" autoplay loop max-pixel-ratio="1" aria-hidden="true"></smoove-player>
```

`max-pixel-ratio` bounds the effective pixel ratio (default: the device
ratio). `1` is indistinguishable on a dim backdrop and cuts paint work ~4× on
retina desktops, more on dpr-3 phones. Pair it with a comp authored for
backdrop duty — 30fps, no `shadowBlur` (see the **smoove-video** skill's
performance rule); the player can't fix a comp that blurs dozens of shapes
per frame. Also honor `prefers-reduced-motion` by calling `player.pause()`.

## Gotchas — fast fixes

- **Blank player, no console error → composition set as an attribute.** An
  object can't ride an HTML attribute. Set the `.composition` *property* (in
  React, via a ref). Verify in the page: `$0.composition` should be your comp,
  and `$0.composition.getChildren().length` should be > 0.
- **Intermittent blank on refresh under SSR/hydration → mount client-only.**
  The player injects its canvas chrome on `connectedCallback`; if it upgrades
  before React hydrates, hydration tears it down and recreates it over a
  cached (possibly stale) module. Gate every `<smoove-player>` behind a
  client-only wrapper (e.g. a `useHydrated`/`ClientOnly` that renders after
  hydration) so React never hydrates over it. This is why the player *pauses*
  (not destroys) on disconnect — a re-imported `export default comp` singleton
  must survive reconnect.
- **Player computes to 0×0 / paints off-screen → `styles.css` width cascade.**
  `player.css` sets `smoove-player { width: 100% }` and is injected *after*
  your page styles, so a bare `smoove-player { width: ... }` rule loses the
  cascade; inside a centering grid the `100%` goes cyclic → 0×0. Raise
  specificity (`body > smoove-player { ... }`) or set width inline.
- **Choppy playback on big/retina screens, or phone scroll jank → too many
  pixels or shadow blur.** Cap the player with `max-pixel-ratio="1"` for
  backdrop use (above), and audit the comp for `shadowBlur` on animated
  shapes — it profiles as the dominant per-frame cost; the smoove-video
  skill's performance rule has gradient-glow replacements.
- **`konva` is a peer dependency.** The consuming app pins the `konva` version;
  the player does not bundle it (except the standalone build). Mismatched or
  missing `konva` shows up as construction/render errors.
- **`createRequire` error from a Vite build, or on page load: update
  `@smoove/core`.** Versions up to 0.5.3 pulled a `node:module` import into the
  browser bundle and needed a stub aliased to `/^node:module$/`. Newer versions
  need no stub, so delete it after updating.
