/**
 * The page's own Konva, or `undefined`. Konva takes over `window.Konva` when it
 * loads, and logs an error if it finds another copy there. So this module must
 * load before Konva: it remembers the page's copy and clears the global, and
 * `standalone.ts` puts the copy back.
 */
const page = globalThis as { Konva?: unknown };

export const pageKonva: unknown = page.Konva;

// Not `delete`: that throws for a global the page made with `var`.
if (pageKonva !== undefined) page.Konva = undefined;
