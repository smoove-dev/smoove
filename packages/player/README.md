# @smoove/player

A framework-agnostic web component that plays a
[smoove](https://smoove.dev) `Composition` like an HTML5 `<video>`.

`<smoove-player>` letterbox-scales the stage to its box and adds fullscreen,
click and keyboard control, an imperative API, and a set of DOM events. Use
it from plain HTML, React, Vue, Svelte, or anything that can put an element
on a page.

## Install

```sh
pnpm add konva @smoove/core @smoove/player
```

`konva` and `@smoove/core` are peer dependencies (`lit` and `@lit/context`
are bundled). Import the package once to register the elements, then opt
into the default styling:

```ts
import "@smoove/player"; // registers <smoove-player> and the controls
import "@smoove/player/styles.css"; // opt-in default styling
```

## Usage

Hand the player a composition in one of two ways, or give it a list.

**Assign it imperatively.** Set the `composition` property to a live
`Composition`. The player owns the canvas and mounts the stage itself:

```html
<smoove-player controls loop style="width: 640px; aspect-ratio: 16/9"></smoove-player>
```

```ts
document.querySelector("smoove-player").composition = comp;
```

**Point `src` at a module.** Like `<video src>`, the player `import()`s
the URL and resolves its default export (a `Composition`, or a sync/async
factory returning one):

```html
<smoove-player src="https://cdn.example/orbit.js" controls loop></smoove-player>
```

**Set a `playlist`** to play several in a row. The player prepares the next one
while the current one plays:

```ts
document.querySelector("smoove-player").playlist = [() => createIntro(), () => createStory()];
```

Give each video an `aria-label`, so a screen reader can say what it is. For a
decorative one, use `aria-hidden="true"` and leave `controls` off.

```html
<smoove-player src="/intro.js" controls aria-label="Meet smoove, a short intro"></smoove-player>
```

A screen reader can't read text on a canvas. Write what the video says in the
composition, and the player offers it. `captions` are for spoken words, by
frame, and viewers turn them on with a button or the `c` key:

```ts
const comp = new Composition({
  id: "intro",
  fps: 30,
  durationInFrames: 180,
  transcript: "Meet smoove. Make videos with code.",
  captions: { 0: "Meet smoove", 60: "Make videos with code", 120: "" },
});
```

## No bundler? Use the CDN build

A self-contained build bundles Konva and the core authoring API, registers
every element, and exposes `window.Smoove`. It leaves the page's own
`window.Konva` alone:

```html
<script type="module" src="https://cdn.jsdelivr.net/npm/@smoove/player/dist/player.global.js"></script>
```

The same file is published on unpkg and through the
`@smoove/player/standalone` export.

## Docs

Full documentation lives at [smoove.dev](https://smoove.dev).

## License

MIT
