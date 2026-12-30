import {
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "vite";
import { afterEach, describe, expect, it } from "vitest";
import { smoove } from "./index.js";

let project = "";

afterEach(() => {
  if (project) rmSync(project, { recursive: true, force: true });
});

/** A one-page app whose entry imports a composition that imports a video. */
function makeProject(): string {
  // realpath: macOS tmp is a symlink, which Vite's HTML step rejects.
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "smoove-comp-url-")));
  writeFileSync(join(dir, "clip.mp4"), Buffer.alloc(64 * 1024, 7));
  writeFileSync(join(dir, "demo.ts"), `import clip from "./clip.mp4";\nexport default { clip };\n`);
  writeFileSync(join(dir, "main.ts"), `import url from "./demo.ts?comp-url";\nconsole.log(url);\n`);
  writeFileSync(join(dir, "index.html"), `<script type="module" src="./main.ts"></script>`);
  return dir;
}

async function buildProject(compAssetBase?: string) {
  project = makeProject();
  await build({
    root: project,
    configFile: false,
    logLevel: "silent",
    plugins: [smoove({ agent: false, compAssetBase })],
  });
  const assets = join(project, "dist/assets");
  const files = readdirSync(assets);
  const demo = files.find((f) => /^demo-[0-9a-f]{8}\.js$/.test(f));
  const video = files.find((f) => /^clip-.+\.mp4$/.test(f));
  return {
    demo: demo ? readFileSync(join(assets, demo), "utf8") : "",
    video,
    videoBytes: video ? readFileSync(join(assets, video)).length : 0,
  };
}

describe("?comp-url media", () => {
  it("emits imported media as files instead of inlining them", async () => {
    const { demo, video, videoBytes } = await buildProject();
    expect(video).toBeDefined();
    expect(videoBytes).toBe(64 * 1024);
    expect(demo).not.toContain("data:video");
    expect(demo).toContain(`"/assets/${video}"`);
  });

  it("points media at compAssetBase when it is set", async () => {
    const { demo, video } = await buildProject("https://media.example.com/");
    expect(video).toBeDefined();
    expect(demo).toContain(`"https://media.example.com/assets/${video}"`);
  });
});

describe("?comp-url Konva", () => {
  async function buildDemo(source: string): Promise<string> {
    project = makeProject();
    writeFileSync(join(project, "demo.ts"), source);
    await build({
      root: project,
      configFile: false,
      logLevel: "silent",
      plugins: [smoove({ agent: false })],
    });
    const assets = join(project, "dist/assets");
    const demo = readdirSync(assets).find((f) => /^demo-[0-9a-f]{8}\.js$/.test(f)) ?? "";
    return readFileSync(join(assets, demo), "utf8");
  }

  const source = `import Konva from "konva";
import Core from "konva/lib/Core.js";
import Index from "konva/lib/index.js";
import { Shape } from "konva/lib/Shape.js";
import { Tag } from "konva/lib/shapes/Label.js";
import { Image } from "konva/lib/shapes/Image";
import { Blur } from "konva/lib/filters/Blur.js";
export default [Konva.Group, Core.Group, Index.Group, Shape, Tag, Image, Blur];
`;
  const makeKonva = () => ({
    Group: class {},
    Shape: class {},
    Tag: class {},
    Image: class {},
    Filters: { Blur: () => {} },
  });

  /** Run the built `source` on a page with these globals. It must use `Konva`. */
  async function expectUses(Konva: ReturnType<typeof makeKonva>, window: object) {
    const code = await buildDemo(source);
    const globals = globalThis as { window?: unknown };
    globals.window = window;
    try {
      const composition = await import(`data:text/javascript,${encodeURIComponent(code)}`);
      const { Group, Shape, Tag, Image, Filters } = Konva;
      const expected = [Group, Group, Group, Shape, Tag, Image, Filters.Blur];
      expect(composition.default).toHaveLength(expected.length);
      for (const [i, value] of expected.entries()) expect(composition.default[i]).toBe(value);
    } finally {
      delete globals.window;
    }
  }

  // An older player only sets `window.Konva`.
  it("takes Konva's classes and filters from the player's Konva", async () => {
    const Konva = makeKonva();
    await expectUses(Konva, { Konva });
  });

  it("uses SmooveKonva when the page has its own Konva", async () => {
    const SmooveKonva = makeKonva();
    await expectUses(SmooveKonva, { SmooveKonva, Konva: { mine: true } });
  });

  it.each([
    ["a path that doesn't exist", "Nope", "konva/lib/shapes/Nope.js"],
    ["a module that isn't on the player's Konva", "Factory", "konva/lib/Factory.js"],
    ["a name that isn't on the player's Konva", "stringToArray", "konva/lib/shapes/Text.js"],
  ])("fails the build for %s", async (_case, name, path) => {
    const source = `import { ${name} } from "${path}";\nexport default ${name};\n`;
    await expect(buildDemo(source)).rejects.toThrow(path);
  });
});
