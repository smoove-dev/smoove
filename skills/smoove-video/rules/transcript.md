# Transcript and captions fields

Text on the canvas is invisible to a screen reader, and a deaf viewer can't
hear a voiceover. Two fields of the `Composition` carry the words, and the
player shows them. Write them for every video, after the copy is final.

Pick by what the video has:

- Text and no speech: write `transcript`.
- A voiceover, and the video doesn't draw the spoken words: write `captions`.
  The player uses them as the transcript too.
- A voiceover, and the video draws the spoken words itself (see
  [captions.md](captions.md)): write `transcript` and no `captions`, or viewers
  see the words twice.
- Nothing to read, such as a background: write `transcript: ""`.

## A silent video

Keep the message and leave out decorative words, such as a giant word behind
the title or a label in a mock screen. Describe a picture or chart that
matters. One sentence per line, because each line becomes a paragraph:

```ts
const comp = new Composition({
  id: "half-year",
  fps: 30,
  durationInFrames: 240,
  transcript: `Sales grew every month this year.
A bar chart rises from 20 orders in January to 90 in June.
Thank you for a great half year.`,
});
```

Only say what the video says or shows. Write it in the video's own language.

## A voiceover

Keys are whole frames. Text shows until the next key, and `""` clears the
screen. Use the words as spoken, up to two short lines at a time:

```ts
const fps = 30;
const comp = new Composition({
  id: "intro",
  fps,
  durationInFrames: 180,
  captions: {
    0: "Meet smoove.",
    [Math.round(1.8 * fps)]: "Make videos with code.",
    [Math.round(4.2 * fps)]: "",
  },
});
```

Take the times from the transcript of the recording ([footage.md](footage.md)).
A key like `59.94` throws, so round every time you calculate. Add a separate
`transcript` only when the picture shows something that nobody says.

## Words that come from props

Either field can be a function, async or not. It gets
`{ props, fps, durationInFrames }`:

```ts
transcript: ({ props }) => `Welcome, ${props.name}.`,
```

It runs before playback starts and again after the props change, never in an
export. So don't draw anything from its result: a rendered video wouldn't have
it.

## Check it

`npx smoove agent check --only a11y` warns with `a11y/no-transcript` when a
video shows text and has neither field, and lists the text it shows. Write the
transcript from the message of the video, not by pasting that list.
