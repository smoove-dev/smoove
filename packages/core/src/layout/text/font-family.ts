import type Konva from "konva";

/** One entry of a `fontFamily` list; a comma inside quotes belongs to the name. */
const FAMILY = /\s*(?:"[^"]*"|'[^']*')[^,]*|[^,]+/g;
/** A one-word name CSS can read without quotes. Generic names like `sans-serif` all qualify. */
const IDENTIFIER = /^-?[a-z_\u0080-\uffff][\w\u0080-\uffff-]*$/i;
/** Words CSS reserves, so a font with one of these names needs quotes. */
const RESERVED = /^(?:default|inherit|initial|unset|revert|revert-layer)$/i;

/**
 * A `fontFamily` list as CSS needs it: a name it can't read bare, like
 * `Source Sans 3` or `8bit`, gets quotes. The browser rejects the whole font
 * string otherwise, and a canvas then silently keeps its previous font.
 */
export function cssFontFamily(fontFamily: string): string {
  const names = (fontFamily.match(FAMILY) ?? []).map((entry) => {
    const name = entry.trim();
    if (/^["']/.test(name)) return name;
    if (IDENTIFIER.test(name) && !RESERVED.test(name)) return name;
    // Fonts are registered under the exact name, so its spaces stay. A CSS
    // string can't hold a line break.
    return `"${name.replace(/\s*[\n\r\f]\s*/g, " ")}"`;
  });
  return names.join(", ");
}

/** Konva's canvas font string, which on its own quotes only names with a space. */
export function canvasFont(text: Konva.Text | Konva.TextPath): string {
  return `${text.fontStyle()} ${text.fontVariant()} ${text.fontSize()}px ${cssFontFamily(text.fontFamily())}`;
}
