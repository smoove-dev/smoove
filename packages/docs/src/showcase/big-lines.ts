const MAX_LINES = 4;

/**
 * Break a name between its words so that it gets as large as it can in a box.
 * `widthOf` is a text's width at font size 1, and a line is as tall as the size.
 *
 * This runs on every frame and measuring is slow, so the breaks are chosen from
 * the widths of single words. Only the chosen lines are measured whole.
 */
export function bigLines(
  name: string,
  widthOf: (text: string) => number,
  box: { width: number; height: number },
): { lines: string[]; size: number } {
  const words = name.split(/\s+/).filter(Boolean);
  const [first] = words;
  let best: { lines: string[]; size: number } = { lines: [], size: 0 };
  if (first === undefined) return best;

  const widths = words.map(widthOf);
  // What joining two words adds to their widths.
  const joint = widthOf(`${first} ${first}`) - 2 * (widths[0] ?? 0);
  const breaks = narrowest(widths, joint, Math.min(MAX_LINES, words.length));
  for (const starts of breaks) {
    const lines = starts.map((start, i) => words.slice(start, starts[i + 1]).join(" "));
    const widest = Math.max(...lines.map(widthOf));
    const size = Math.min(box.width / widest, box.height / lines.length);
    if (size > best.size) best = { lines, size };
  }
  return best;
}

/** For 1 line, 2 lines and so on: where each line starts, so that the widest is narrowest. */
function narrowest(widths: number[], joint: number, most: number): number[][] {
  type Plan = { widest: number; starts: number[] };
  // plans[end] covers the words before `end`.
  let plans: (Plan | undefined)[] = [{ widest: 0, starts: [] }];
  const found: number[][] = [];
  for (let count = 1; count <= most; count++) {
    const next: (Plan | undefined)[] = [];
    for (let end = count; end <= widths.length; end++) {
      let line = -joint;
      for (let start = end - 1; start >= count - 1; start--) {
        line += (widths[start] ?? 0) + joint;
        const before = plans[start];
        if (!before) continue;
        const widest = Math.max(before.widest, line);
        if (widest < (next[end]?.widest ?? Number.POSITIVE_INFINITY)) {
          next[end] = { widest, starts: [...before.starts, start] };
        }
      }
    }
    plans = next;
    const whole = plans[widths.length];
    if (whole) found.push(whole.starts);
  }
  return found;
}
