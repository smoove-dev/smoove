/**
 * Moves whenever the set of loaded fonts may have changed, since the same text
 * then measures differently with no attribute written. Compare, don't interpret.
 */
let version = 1;

/** What we use of `document.fonts`. Not every TypeScript version types all of it. */
interface PageFonts {
  forEach(visit: (face: PageFace) => void): void;
  addEventListener?(type: "loadingdone", listener: () => void): void;
}

type PageFace = Pick<
  FontFace,
  "status" | "family" | "weight" | "style" | "stretch" | "unicodeRange"
>;

/** The page's font set, once we listen to it. */
let watched: PageFonts | null = null;
/** What {@link facesChanged} read of each face in it, one after the other, as last seen. */
const seen: unknown[] = [];
/** The pass running now, and whether it has been through the faces. */
let pass: { checked: boolean } | null = null;

export function bumpFontVersion(): void {
  version += 1;
}

export function fontVersion(): number {
  const fonts = (globalThis as unknown as { document?: { fonts?: PageFonts } }).document?.fonts;
  // Not every stand-in for a page can list its faces.
  if (!fonts?.forEach) return version;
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
 * can hold a thousand. Only for layouts that follow each other directly. Code
 * in between that could add a face goes in {@link mayAddFonts}.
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

/** Run `fn`, which may add faces, so that it and all that follows it look again. */
export function mayAddFonts(fn: () => void): void {
  const outer = pass;
  pass = null;
  try {
    fn();
  } finally {
    pass = outer;
    if (outer) outer.checked = false;
  }
}

/**
 * Whether a face came, went, loaded or was edited since the last call. The event
 * isn't enough: it comes a moment after the face can be drawn with, and a face
 * added already loaded, taken away or edited fires none.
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
    const { status } = face;
    see(status);
    // Most of a page's thousand faces never load, and reading these takes time.
    // Drawing or measuring text that needs such a face loads it, which shows in its status.
    if (status === "unloaded") return;
    see(face.family);
    see(face.weight);
    see(face.style);
    see(face.stretch);
    see(face.unicodeRange);
  });
  if (seen.length !== at) {
    seen.length = at;
    changed = true;
  }
  return changed;
}
