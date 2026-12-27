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
/** The layout pass running now, and whether it has been through the faces. */
let pass: { checked: boolean } | null = null;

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
  if (pass?.checked) return version;
  if (facesChanged(fonts)) version += 1;
  if (pass) pass.checked = true;
  return version;
}

/**
 * Run `layouts`, going through the page's faces once for all of them: a page
 * can hold a thousand. Only for layouts that follow each other directly, with
 * no updater in between that could add a face.
 */
export function shareFontCheck(layouts: () => void): void {
  const outer = pass;
  pass = { checked: false };
  try {
    layouts();
  } finally {
    pass = outer;
  }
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
