export const MOST_PHOTOS = 12;

/** The music has 142 beats a minute, and four beats in a bar. */
export const bar = (n: number) => Math.round((n * 4 * 60 * 30) / 142);
const INTRO = 2;
const ENDING = 4;

/** Every photo gets a bar, so more photos make a longer video. */
export const lengthFor = (photos: number) => bar(INTRO + photos + ENDING);
/** The frame where a photo comes in. One past the last is where the ending starts. */
export const photoAt = (index: number) => bar(INTRO + index);

/** Some of the photos, picked evenly from first to last. */
export function spread<T>(all: T[], count: number): T[] {
  if (count >= all.length) return all;
  return Array.from({ length: count }, (_, i) => {
    const at = count === 1 ? 0 : Math.round((i * (all.length - 1)) / (count - 1));
    return all[at] as T;
  });
}

export type Cell = { x: number; y: number; width: number; height: number };

/** Places for all photos together. Rows with fewer photos have wider ones. */
export function cells(count: number, box: { width: number; height: number }, gap: number): Cell[] {
  const columns = count <= 2 ? 1 : count <= 6 ? 2 : 3;
  const rows = Math.ceil(count / columns);
  const height = (box.height - gap * (rows - 1)) / rows;
  const short = rows * columns - count;
  return Array.from({ length: rows }, (_, row) => {
    // The rows that miss one are spread from the top.
    const inRow = columns - (row < short ? 1 : 0);
    const width = (box.width - gap * (inRow - 1)) / inRow;
    return Array.from({ length: inRow }, (_, column) => ({
      x: column * (width + gap),
      y: row * (height + gap),
      width,
      height,
    }));
  })
    .flat()
    .slice(0, count);
}
