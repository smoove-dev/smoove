import type { Composition } from "@smoove/core";

/**
 * Duck-typed `Composition` check — avoids a runtime dependency on `core`
 * (it stays a type-only import). A Composition is a `Konva.Stage`
 * (`setContainer`) that also exposes the engine's `refresh()`.
 */
export function isComposition(v: unknown): v is Composition {
  return (
    typeof v === "object" &&
    v !== null &&
    typeof (v as { setContainer?: unknown }).setContainer === "function" &&
    typeof (v as { refresh?: unknown }).refresh === "function"
  );
}

/**
 * Resolve a remote module's default export to a live {@link Composition},
 * unwrapping factories (sync/async) and `{ default }` nesting along the way.
 */
export async function resolveComposition(
  input: unknown,
  what = "remote src did not resolve to a Composition — expected a default export of a Composition or a factory returning one",
): Promise<Composition> {
  let value: unknown = input;
  for (let i = 0; i < 5; i++) {
    value = await value;
    if (isComposition(value)) return value;
    if (typeof value === "function") {
      value = (value as () => unknown)();
      continue;
    }
    if (typeof value === "object" && value !== null && "default" in value) {
      value = (value as { default: unknown }).default;
      continue;
    }
    break;
  }
  throw new Error(`[smoove] ${what}`);
}

/**
 * Import a module and resolve its default export. A relative URL resolves
 * against the document, like `<video src>` (a bare dynamic import resolves
 * relative to this module).
 */
export async function importComposition(url: string): Promise<Composition> {
  const mod = (await import(/* @vite-ignore */ absoluteUrl(url))) as { default?: unknown };
  return resolveComposition("default" in mod ? mod.default : mod);
}

export function absoluteUrl(url: string): string {
  return new URL(url, document.baseURI).href;
}
