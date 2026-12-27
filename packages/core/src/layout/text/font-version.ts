/**
 * Moves whenever the set of loaded fonts may have changed, since the same text
 * then measures differently with no attribute written. Compare, don't interpret.
 */
let version = 1;

/** What we use of `document.fonts`. Not every TypeScript version types all of it. */
interface PageFonts {
  forEach(visit: (face: { status: string }) => void): void;
  addEventListener?(type: "loadingdone", listener: () => void): void;
}

/** The page's font set, once we listen to it. */
let watched: PageFonts | null = null;
/** Each face in it and its status, one after the other, as last seen. */
const seen: unknown[] = [];

export function bumpFontVersion(): void {
  version += 1;
}

export function fontVersion(): number {
  const fonts = (globalThis as unknown as { document?: { fonts?: PageFonts } }).document?.fonts;
  if (!fonts) return version;
  if (fonts !== watched) {
    watched = fonts;
    fonts.addEventListener?.("loadingdone", bumpFontVersion);
  }
  if (facesChanged(fonts)) version += 1;
  return version;
}

/**
 * Whether a face came, went or loaded since the last call. The event isn't
 * enough: it comes a moment after the face can be drawn with, and a face added
 * already loaded, or taken away, fires none.
 */
function facesChanged(fonts: PageFonts): boolean {
  let changed = false;
  let at = 0;
  const see = (value: unknown): void => {
    if (seen[at] !== value) changed = true;
    seen[at++] = value;
  };
  fonts.forEach((face) => {
    see(face);
    see(face.status);
  });
  if (seen.length !== at) {
    seen.length = at;
    changed = true;
  }
  return changed;
}
