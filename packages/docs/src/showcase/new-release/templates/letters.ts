import { Rect } from "@smoove/core";
import RubikMonoOne from "@smoove/google-fonts/rubik-mono-one";
import { textDirection } from "../../direction";
import { hebrew, pop, word } from "../../kit";
import type { Listening } from "../composition";
import { joinLines, outNow } from "../lines";

const MOST_LETTERS = 24;
const PAD = 40;
/** The part of the line height that a capital fills. */
const CAP = 0.7;

/** The title is the instrument. Every letter stretches with its own part of the sound. */
export function letters({ comp, scene, width, height, hear }: Listening): void {
  scene.add(new RubikMonoOne({ weights: ["400"], styles: ["normal"] }), ...hebrew());
  const back = new Rect({ width, height });
  const bars = Array.from({ length: MOST_LETTERS * 3 }, () => new Rect({}));
  scene.add(back, ...bars);
  const rows = Array.from({ length: 3 }, () =>
    Array.from({ length: MOST_LETTERS }, () => word("Rubik Mono One")),
  );
  scene.add(...rows.flat().map(({ node }) => node));
  const artist = word("Rubik Mono One");
  scene.add(artist.node);

  scene.register((at) => {
    const live = comp.props.get();
    const levels = hear(at);
    back.fill(live.background);
    for (const bar of bars) bar.visible(false);

    const lines = joinLines(live.title.toUpperCase(), 3);
    const room = (height - 150 - PAD) / Math.max(1, lines.length);
    rows.forEach((row, r) => {
      const chars = [...(lines[r] ?? "")].slice(0, MOST_LETTERS);
      if (textDirection(lines[r] ?? "") === "rtl") chars.reverse();
      const wide = (width - PAD * 2) / Math.max(1, chars.length);
      row.forEach((letter, i) => {
        const char = chars[i];
        letter.node.visible(char !== undefined && char !== " ");
        if (char === undefined || char === " ") return;
        const place =
          r * 5 +
          (i / Math.max(1, chars.length - 1)) * (levels.length - 1 - (lines.length - 1) * 5);
        const level = levels[Math.min(levels.length - 1, Math.round(place))] ?? 0;
        const enter = pop(at, 2 + i * 2 + r * 6, 200, 13);
        const natural = letter.widthOf(char);
        const tall = (room - 14) * (0.3 + 0.7 * level ** 0.6) * enter;
        letter.set({ text: char, size: 100, fill: level > 0.6 ? live.accent : live.ink });
        letter.node.scale({ x: (wide - 8) / (natural * 100), y: tall / (100 * CAP) });
        // The first line hangs from the top, the last stands on the bottom.
        const top = PAD + r * room;
        const anchor = lines.length === 1 ? 1 : r / (lines.length - 1);
        const y = top + (room - 14 - tall) * anchor;
        const above = ((1 - CAP) / 2) * (tall / CAP);
        letter.node.position({ x: PAD + i * wide + 4, y: y - above });
        const bar = bars[r * MOST_LETTERS + i];
        bar?.setAttrs({
          visible: true,
          x: PAD + i * wide + 4,
          y: top,
          width: wide - 8,
          height: room - 14,
          fill: live.accent,
          opacity: 0.1 + 0.25 * level ** 3,
        });
      });
    });
    artist.set({
      text: outNow(live.artist),
      size: 54,
      fill: live.accent,
      x: PAD + 4,
      y: height - 104 + (1 - pop(at, 16)) * 200,
      within: width - PAD * 2,
    });
  });
}
