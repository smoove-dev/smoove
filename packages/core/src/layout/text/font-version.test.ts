import { afterEach, expect, it, vi } from "vitest";
import { fontVersion } from "./font-version.js";

afterEach(() => vi.unstubAllGlobals());

/** Whether `change` moves the version. */
function moves(change: () => void): boolean {
  const before = fontVersion();
  change();
  return fontVersion() !== before;
}

/** A page's `document.fonts` holding `faces`. A `Set` iterates the same way. */
function page(...faces: { status: string }[]) {
  const events = new EventTarget();
  const fonts = Object.assign(new Set(faces), {
    addEventListener: events.addEventListener.bind(events),
  });
  vi.stubGlobal("document", { fonts });
  fontVersion();
  return { fonts, finish: () => events.dispatchEvent(new Event("loadingdone")) };
}

it("stands still while the page's fonts do", () => {
  page({ status: "loaded" });
  expect(moves(() => {})).toBe(false);
});

it("moves when the page finishes loading fonts", () => {
  const { finish } = page();
  expect(moves(finish)).toBe(true);
  expect(moves(() => {})).toBe(false);
});

it("moves as soon as a face has loaded, before the page says so", () => {
  const face = { status: "loading" };
  page(face);
  expect(moves(() => Object.assign(face, { status: "loaded" }))).toBe(true);
  expect(moves(() => {})).toBe(false);
});

it("moves when a loaded face is added, removed or swapped for another", () => {
  const [a, b] = [{ status: "loaded" }, { status: "loaded" }];
  const { fonts } = page(a);
  expect(moves(() => fonts.add(b))).toBe(true);
  expect(moves(() => fonts.delete(b))).toBe(true);
  expect(
    moves(() => {
      fonts.delete(a);
      fonts.add(b);
    }),
  ).toBe(true);
  expect(moves(() => {})).toBe(false);
});
