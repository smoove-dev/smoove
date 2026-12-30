import type Konva from "konva";
import { fullTextOf } from "./findings.js";
import { goTo, type SweepContext } from "./purity.js";

/** The text a video shows, in the order it appears, without repeats. */
export function shownText(ctx: SweepContext): string[] {
  const shown: { text: string }[] = [];
  const latest = new Map<Konva.Node, { text: string }>();
  for (const frame of ctx.samples) {
    goTo(ctx.comp, frame);
    for (const node of ctx.nodes()) {
      if (!node.isVisible() || !(node.getAbsoluteOpacity() > 0)) continue;
      const text = fullTextOf(node)?.replace(/\s+/g, " ").trim();
      if (!text) continue;
      const last = latest.get(node);
      if (last?.text.startsWith(text)) continue;
      // It types itself out, so only the whole text counts.
      if (last && text.startsWith(last.text)) {
        last.text = text;
        continue;
      }
      const entry = { text };
      latest.set(node, entry);
      shown.push(entry);
    }
  }
  return [...new Set(shown.map(({ text }) => text))];
}
