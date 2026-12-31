const files = import.meta.glob<string>(
  [
    "./*/composition.ts",
    "./*/{logic,plan,timing,ear,lines,read-track,presets}.ts",
    "./*/templates/*.ts",
    "./{kit,big-lines,direction}.ts",
  ],
  { query: "?raw", import: "default" },
);

/** The code of a video, from the composition down to what all videos share. */
export async function loadSources(slug: string): Promise<{ name: string; code: string }[]> {
  const own = `./${slug}/`;
  const names = Object.keys(files).filter(
    (path) => path.startsWith(own) || path.split("/").length === 2,
  );
  const rank = (path: string) =>
    path.endsWith("/composition.ts")
      ? 0
      : path.includes("/templates/")
        ? 1
        : path.startsWith(own)
          ? 2
          : 3;
  names.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
  return Promise.all(
    names.map(async (path) => ({
      name: path.startsWith(own) ? path.slice(own.length) : `../${path.slice(2)}`,
      code: (await files[path]?.()) ?? "",
    })),
  );
}
