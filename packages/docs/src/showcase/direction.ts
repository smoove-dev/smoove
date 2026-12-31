/** The reading direction of a visitor's text, from its first letter. */
export function textDirection(text: string): "ltr" | "rtl" {
  const letter = text.match(/\p{L}/u)?.[0] ?? "";
  return /[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}]/u.test(letter)
    ? "rtl"
    : "ltr";
}
