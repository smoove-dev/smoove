/** One word on each line. With too many words, the shortest neighbors share one. */
export function joinLines(text: string, most: number): string[] {
  const lines = text.split(/\s+/).filter(Boolean);
  while (lines.length > most) {
    const pairs = lines.slice(1).map((line, i) => `${lines[i]} ${line}`);
    const shortest = pairs.reduce(
      (best, pair, i) => (pair.length < (pairs[best] ?? "").length ? i : best),
      0,
    );
    lines.splice(shortest, 2, pairs[shortest] ?? "");
  }
  return lines;
}

/** The line below the title. */
export const outNow = (artist: string) => (artist.trim() ? `${artist}. Out now` : "Out now");
