# Layout — Flex and Block

`Flex` and `Block` (both extend `Konva.Group`) give CSS-flexbox-like auto
layout, built on [flexily](https://www.npmjs.com/package/flexily) (sync, no
async init). Every `Flex`/`Block` in a `Sequence` or `Clip`, at any depth
(inside a plain `Group` too), is checked every tick and laid out again when
something it reads changed. Animated sizes/gaps/content reflow automatically,
no manual wiring.

## When to use Flex

Flex earns its keep when you don't know the content up front. Use
`Flex`/`Block` when:

- text or data comes from `props`,
- a template renders many times with different names, dates or prices,
- a list's length varies.

The layout holds whatever goes in, so nobody re-does the math per render.

Use fixed positions when the copy is static and known up front: a one-off
video, a reel, an explainer with fixed lines. You already know every string,
so `x`/`y` are simpler, exact, and have fewer moving parts (and none of the
limitations below).

```ts
// static copy: place it
const title = new Text({ text: "SMALL GROUPS WIN", x: 90, y: 420, width: 900, fontSize: 120, ellipsis: false });
seq.add(title);
```

Mixing is fine. A fixed-position scene can hold one `Flex`/`Block` for the
part that is dynamic, say a lower third whose name comes from props. Position
its root with `x`/`y` like any other node.

## Flex — layout only, no paint

```ts
import { Flex } from "@smoove/core";

const row = new Flex({
  x: 0, y: 0, width: 1280, height: 720,   // root needs an explicit frame
  flexDirection: "row",                    // "row" | "column" | "row-reverse" | "column-reverse"
  justifyContent: "center",                // flex-start | center | flex-end | space-between | space-around | space-evenly
  alignItems: "center",                    // flex-start | center | flex-end | stretch
  gap: 40,                                 // rowGap / columnGap override it in one direction
  flexWrap: "nowrap",                      // nowrap | wrap | wrap-reverse
  padding: 16,                             // number | [v,h] | [t,r,b,l] | {top,right,bottom,left}
});
row.add(childA, childB);
```

## Block — Flex + paint (background/border/shadow/radius)

```ts
import { Block } from "@smoove/core";

const card = new Block({
  width: "100%",            // px number or "NN%" string — every size prop accepts both
  flexDirection: "column",
  padding: 18,
  gap: 14,
  background: "#161b22",    // or a gradient (below)
  borderSize: 1,
  borderColor: "#374151",
  cornerRadius: 14,
  shadow: { color: "#000", blur: 24, offsetY: 8, opacity: 0.45 },
});
```

Gradient background:

```ts
background: {
  gradient: {
    type: "linear",          // or "radial"
    stops: [[0, "#1f2937"], [1, "#111827"]], // [offset 0..1, color][]
    angle: 135,
  },
},
```

`borderColor`/`borderSize` accept a single value or per-edge
`[top, right, bottom, left]` / `{top, right, bottom, left}`, same shape as
`padding`/`margin`.

A `Block` doesn't clip its children by default, so a photo or a zooming video
pokes out past rounded corners. Set `overflow: "hidden"` to cut children to the
box, inside the border:

```ts
const frame = new Block({ width: 400, height: 300, cornerRadius: 24, overflow: "hidden" });
frame.add(photo); // scale photo from an updater and it stays inside the corners
```

The Block's own shadow and border stay whole (`shadow` needs a `background` to
show, with or without `overflow`), so don't build this with
`clipFunc`, which cuts them too. Layout and `measure()` ignore `overflow`: a
clipped child still measures at its full size.

## Wrapping onto more lines

`flexWrap: "wrap"` starts a new line when the next child doesn't fit. Use it for
tags, chips and grids of cards whose count you don't know:

```ts
const tags = new Flex({ width: 900, flexWrap: "wrap", gap: 16, rowGap: 24 });
for (const label of props.tags) {
  const tag = new Block({ padding: [8, 18], cornerRadius: 999, background: "#1f6feb" });
  tag.add(new Text({ text: label, fontSize: 32, fill: "#fff" }));
  tags.add(tag);
}
```

- A row needs a width to wrap at (its own, or room from its parent), and a column
  needs a height. Without one everything stays on one line.
- `"wrap-reverse"` puts the first line at the bottom and adds new ones above it.
- `gap` is both directions. `rowGap` (vertical) and `columnGap` (horizontal)
  replace it in theirs, in rows and columns alike.
- Leave `height` off and the container is as tall as its lines. With a taller
  `height`, the lines spread out to fill it.
- Inside another `Flex` and with no `width` of its own, it shrinks to the room it
  has. `flexShrink: 0` stops that.
- `justifyContent`, `alignItems` and `flexGrow` work on each line by itself. For
  equal cards that fill the row, give each one `flexBasis` and `flexGrow: 1`.
- An animated width can move a child to another line from one frame to the next.
  That is a jump, not a glide, so keep the width still while it's on screen
  unless you want the jump.

## Child props (on Flex/Block children, and on shape/Image/Text wrappers)

`flexGrow`, `flexShrink`, `flexBasis`, `alignSelf` (`auto | flex-start |
center | flex-end | stretch`), `margin` — all only meaningful on a
`@smoove/core` wrapper (`Block`, `Flex`, `Image`, `Text`, shape wrappers like
`Rect`/`Circle`/`Star`), so import from core rather than `Konva.*` for
anything that needs to sit inside a `Flex`/`Block`.

## Right-to-left layouts

For a scene in Hebrew, Arabic or another right-to-left language, set
`direction: "rtl"` once, on the outermost `Flex` or `Block`:

```ts
const card = new Block({ width: 800, direction: "rtl", padding: 32, gap: 20 });
card.add(icon, label); // reading order: the icon lands at the right
```

- Everything inside inherits it, `Text` included. A node's own `direction` wins.
- Add children in reading order. Don't reverse them, and don't use
  `row-reverse` to fake it: under `"rtl"` that starts at the left.
- In a column, `flex-start` is the right side and `flex-end` the left.
- `padding.left`, margins, borders and corner radii keep their side, so mirror an
  accent border yourself. `x` on the root is still its left edge.

## Animating layout — let it reflow, don't hand-position structure

Once you've chosen a layout (see "When to use Flex" above), mutate flex
*props* (`gap`, `padding`, `flexGrow`, size) in
`sequence.register()` and let the engine recompute positions, rather than
re-deriving every child's `x`/`y` by hand — hand-positioned structure drifts
out of sync the moment content or sizes change, while layout that reflows
stays correct for free:

```ts
// ✅ do: animate the container, children follow
main.register((frame) => {
  growKid.setAttr("flexGrow", 1 + Math.sin(frame / 20));   // layout recomputes from this
  card.width(220 + frame);                                  // any node's own size
  row.setAttr("gap", 4 + 24 * Math.sin(frame / 30));
});

// 🚫 avoid: re-deriving each child's x by hand
children.forEach((c, i) => c.x(i * (120 + gap)));
```

Save manual `x`/`y` math for one-off motion on a node that isn't part of the
layout's structure (see the root-vs-child gotcha below) — not for
positioning things a `Flex`/`Block` could lay out for you.

**Gotcha: a Flex/Block child's `x()`/`y()` belong to the layout.** Each
tick, the sequence (or clip) runs your updaters *first*, then checks
every layout root below it, which re-places every child and
overwrites any `x()`/`y()` you set on a *child* in the same frame. `x()`/`y()`
**do** work on a **root** `Flex`/`Block` (one whose parent isn't a
`Flex`/`Block`: added to the sequence, a clip or a plain `Group`), since
nothing places it but you: see
`rules/assets/flex-card.composition.ts` for a card whose root `Flex` slides via
`card.x()`. To place a node by hand, take it out of the Flex: add it to the
`Sequence` (or a plain `Group`) instead. `opacity()`, `scale()` and
`rotation()` are untouched by layout and are always safe on any node.

**Size is `width()`/`height()`, on every node.** Setting it is the size you
want, and layout reflows around it on the same frame:

```ts
card.width(600);                 // px
card.width(`${40 + frame}%`);    // percent of the parent's content box
card.width("auto");              // back to hugging its content
card.width();                    // reads the laid-out size in px
```

Reading right after a set already sees the new layout. Write percentages from
the frame, as above: the getter returns pixels, so `width(width() + 1)` pins the
node to px from then on. A round shape without a set size (`Circle`, `Arc`,
`RegularPolygon`, …) returns twice its radius instead, which can differ from the
space it takes: a quarter `Arc` with `outerRadius: 40` takes 40 px and returns 80.
Use `measure()` for the bounds it is drawn in.

## Sizing

`width`/`height` accept `number` (px), `` `${number}%` `` (percent of the
parent's content box; on a root `Flex`/`Block`, of the composition), or
`"auto"`. Omit `width`/`height` on a leaf (shape/Image) to let
it report its intrinsic size (`getSelfRect()`-based) instead of being
flex-grown — give it an explicit size if you want it to shrink/grow.

Text never wraps at a height, so a row with a `height` but no `width` keeps long
text on one line: see "Box size, and text that changes" in [text.md](text.md).

See `rules/assets/flex-card.composition.ts` for a complete worked example
(gradient `Block` card, `Image` cover, `Text` heading/body, animated root
width).

## Measuring nodes

`measure(node)` (or `node.measure()` on any smoove wrapper) returns stage-space
bounds `{ x, y, width, height }`, laying the node out on demand — it works even
for sequences that haven't been on screen, so never keep a dead sequence alive
just to read geometry from it. Pass `{ at: localFrame }` to measure at a
specific frame of the node's own sequence (e.g. a previous beat's final frame).
`Text` results add `lines[]` with per-line `ink` rects and `baseline` — anchor
underlines to `baseline` and masks to `ink`, not to the box. Bounds are final
only once fonts are ready (`await comp.whenReady()`).

Stage space includes every parent transform (a scaled `Group`, a moved
`Clip`). To place a node next to a laid-out one, convert into the space of
the parent you are adding to:

```ts
// a badge beside a laid-out label, both under `panel` (which is scaled)
const r = label.getClientRect({ relativeTo: panel }); // panel-local box
badge.x(r.x + r.width + 16);
badge.y(r.y + r.height / 2);

// or from a measure() box: map its corner back into panel space
// (a size converts by dividing by panel.getAbsoluteScale())
const m = measure(label);
const p = panel.getAbsoluteTransform().copy().invert().point({ x: m.x + m.width, y: m.y });
badge.x(p.x + 16);
badge.y(p.y);
```

## Current limitations

As of 0.8. These are bugs, not design: each one has a workaround until it is
fixed.

**On `@smoove/core` 0.4.0 and earlier, a layout behind a plain `Group`
isn't reflowed during playback.** Later versions reflow it. On those
versions only a `Flex`/`Block` added straight to a `Sequence` or `Clip` is
laid out each tick, and one inside a `Group` paints stale positions on a
seek. Add the layout straight to the `Sequence`/`Clip` (a `Clip` is a
`Group`, so put the transform on the clip), or call `measure(row)` at the end
of the owning updater.

**A column with no `width` doesn't hug `Text`, at any level.** It counts its
`Text` as 0 wide: a `Block` column's background is too narrow, and siblings of
a nested column land on top of the text. Give every column that holds `Text` a
`width`. Under `"rtl"` the text runs left from the column's right edge. In a
top-level column with only `Text` that edge is its own `x`, so at `x: 0` the
text is off screen. A row with no `width` does hug its `Text`.

**A plain `Group` or `Clip` with no size counts as 0 wide.** Its content is
drawn to the right of its `x`, so under `"rtl"` it lands past the right edge.
Give a `Group` or `Clip` inside a `Flex`/`Block` a `width` and `height`.

**Auto-width `Text` that names its face with `fontFamily` can keep its
fallback-font width in the browser.** The comp is built before webfonts load,
the label measures against the fallback face, and the measurement isn't
refreshed when the real face lands. A wider real face then clips ("MASSIV") or
truncates with an ellipsis. Node doesn't show it, because fonts are ready there
first. Pass the face as `font` instead, which measures again once it loads (see
[fonts.md](fonts.md)), or give the label an explicit `width` and
`ellipsis: false`.
