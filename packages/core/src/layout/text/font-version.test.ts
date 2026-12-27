import { afterEach, expect, it, vi } from "vitest";
import { fontVersion } from "./font-version.js";

afterEach(() => vi.unstubAllGlobals());

/** Whether `change` moves the version. */
function moves(change: () => void): boolean {
  const before = fontVersion();
  change();
  return fontVersion() !== before;
}

it("moves when the page finishes loading a font, or gains or loses a face", () => {
  const fonts = Object.assign(new EventTarget(), { size: 1 });
  vi.stubGlobal("document", { fonts });
  fontVersion();
  expect(moves(() => {})).toBe(false);
  expect(moves(() => fonts.dispatchEvent(new Event("loadingdone")))).toBe(true);
  // Adding a face that has already loaded fires no event.
  expect(moves(() => Object.assign(fonts, { size: 2 }))).toBe(true);
  expect(moves(() => {})).toBe(false);
});
