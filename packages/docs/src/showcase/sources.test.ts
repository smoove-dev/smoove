import { posix } from "node:path";
import { describe, expect, it } from "vitest";
import { loadSources } from "./sources";

const VIDEOS = ["sale-ad", "year-in-photos", "race-finisher", "new-release", "weekly-report"];

describe("loadSources", () => {
  it.each(VIDEOS)("shows every file that the code of %s imports", async (slug) => {
    const sources = await loadSources(slug);
    const shown = new Set(sources.map(({ name }) => posix.join(slug, name)));
    const missing = sources.flatMap(({ name, code }) =>
      [...code.matchAll(/^(?:import|export) (?!type)[^;]*?from "(\.[^"]+)";/gm)]
        .map(([, path = ""]) => posix.join(slug, posix.dirname(name), path))
        .filter((path) => !/\.\w+(\?.*)?$/.test(path) && !shown.has(`${path}.ts`)),
    );
    expect(missing).toEqual([]);
  });
});
