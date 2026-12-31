/** How much of the last level is left after one frame. */
const FALL = 0.8;

/**
 * Turns the raw loudness of every band into levels from 0 to 1 that look good on
 * screen: they jump up with the sound and sink back. The whole track is worked out
 * once, so a frame always looks the same, also after a seek.
 */
export function listen(
  bandsAt: (frame: number) => ArrayLike<number>,
  length: number,
): (frame: number) => number[] {
  let levels: number[][] | null = null;

  const measure = (): number[][] | null => {
    const raw = Array.from({ length }, (_, frame) => Array.from(bandsAt(frame)));
    const loudest = (raw[0] ?? []).map((_, band) =>
      Math.max(...raw.map((bands) => bands[band] ?? 0)),
    );
    // Some of the lowest bands are too narrow to ever hold a sound.
    const bands = loudest.flatMap((peak, band) => (peak > 0 ? [{ peak, band }] : []));
    // Still loading
    if (bands.length === 0) return null;
    let last: number[] = [];
    return raw.map((now) => {
      last = bands.map(({ peak, band }, i) =>
        Math.max((now[band] ?? 0) / peak, (last[i] ?? 0) * FALL),
      );
      return last;
    });
  };

  return (frame) => {
    levels ??= measure();
    const at = Math.min(length - 1, Math.max(0, Math.round(frame)));
    return levels?.[at] ?? Array.from(bandsAt(at), () => 0);
  };
}
