/** The number typed into a field, or null when it can't be used. */
export function parseNumber(text: string, min: number): number | null {
  if (text.trim() === "") return null;
  const value = Number(text);
  return Number.isFinite(value) && value >= min ? value : null;
}

/** What a number field shows: the visitor's own typing, until the value changes elsewhere. */
export const textOf = (typed: { text: string; value: number } | null, value: number) =>
  typed?.value === value ? typed.text : String(value);

/** True when a value that didn't load has no field on the page that says so. */
export const someUnseen = (failed: string[], fields: string[]) =>
  failed.some((prop) => !fields.includes(prop));

/** Before the file window opens, so that picking the same file again counts as a change. */
export const forgetFile = (event: { currentTarget: { value: string } }) => {
  event.currentTarget.value = "";
};
