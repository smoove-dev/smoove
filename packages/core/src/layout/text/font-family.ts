import type Konva from "konva";

/** One entry of a `fontFamily` list; a comma inside quotes belongs to the name. */
const FAMILY = /(?:"[^"]*"|'[^']*'|[^,])+/g;
/** A one-word name CSS can read without quotes. Generic names like `sans-serif` all qualify. */
const IDENTIFIER = /^-?[a-z_\u0080-\uffff][\w\u0080-\uffff-]*$/i;

/**
 * A `fontFamily` list as CSS needs it: a name it can't read bare, like
 * `Source Sans 3` or `8bit`, gets quotes. The browser rejects the whole font
 * string otherwise, and a canvas then silently keeps its previous font.
 */
export function cssFontFamily(fontFamily: string): string {
  const names = (fontFamily.match(FAMILY) ?? []).map((entry) => {
    const name = entry.trim();
    if (/^["']/.test(name) || IDENTIFIER.test(name)) return name;
    return `"${name.replace(/\s+/g, " ")}"`;
  });
  return names.join(", ");
}

/** Konva's canvas font string, which on its own quotes only names with a space. */
export function canvasFont(text: Konva.Text | Konva.TextPath): string {
  return `${text.fontStyle()} ${text.fontVariant()} ${text.fontSize()}px ${cssFontFamily(text.fontFamily())}`;
}
