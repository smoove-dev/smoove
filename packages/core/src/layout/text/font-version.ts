/**
 * Moves whenever the set of loaded fonts may have changed, since the same text
 * then measures differently with no attribute written. Compare, don't interpret.
 */
let version = 1;

/** The page's font set, once we listen to it. */
let watched: FontFaceSet | null = null;
let faces = 0;

export function bumpFontVersion(): void {
  version += 1;
}

export function fontVersion(): number {
  const fonts = (globalThis as { document?: { fonts?: FontFaceSet } }).document?.fonts;
  if (!fonts) return version;
  if (fonts !== watched) {
    watched = fonts;
    fonts.addEventListener?.("loadingdone", bumpFontVersion);
  }
  // A face added already loaded, or taken away, fires no event.
  if (fonts.size !== faces) {
    faces = fonts.size;
    version += 1;
  }
  return version;
}
