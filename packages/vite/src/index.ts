import { createHash } from "node:crypto";
import { sep } from "node:path";
import { createAgentBridge } from "@smoove/agent/server";
import { type Plugin as EsbuildPlugin, build as esbuildBuild } from "esbuild";
import { type Plugin, type ResolvedConfig, transformWithEsbuild, type ViteDevServer } from "vite";
import { SOURCE_MODULE, SOURCE_MODULE_CODE, tagSources } from "./source-tags.js";

/**
 * @smoove/vite — makes the studio feel like a framework under Vite.
 *
 * It wires HMR for you. A registry module is authored as
 * `export default defineRegistry([pulse, ribbon, …])`, where each identifier is
 * the default export of a demo directory (`./compositions/pulse` →
 * `index.ts` default-exporting a `RegistryEntry`). The plugin rewrites the
 * default export into a named binding and appends the `import.meta.hot.accept`
 * block that re-registers an entry's composition on source edits — so you never
 * write `import.meta.hot`.
 *
 * Editing a demo's `composition.ts` propagates up through its `index.ts` to the
 * registry boundary; the handler calls `registry.update(entry.id,
 * entry.composition, entry.checks, entry)`, and the studio rebuilds + remounts
 * in place (preserving selection, playhead, and the props whose keys the
 * schema still has).
 *
 * Without the plugin everything still works — you just wire HMR by hand.
 *
 * It also fixes assets for server rendering: a composition imports media and
 * fonts as Vite URLs (`import clip from "./clip.mp4"`, `import face from
 * "./font.woff2?url"`), which the browser player/`FontFace` can use but the
 * headless renderer's ffmpeg/skia can't open. In the SSR build the plugin
 * rewrites those imports to an absolute FILESYSTEM path; the client build is
 * untouched. So `new Video({ src: clip })` and `new Font({ faces: [{ src: face }]
 * })` just work in both — no per-`src` helper to remember. (The `?url` query is
 * stripped before matching, so both bare and `?url` imports are handled.)
 *
 * It also serves compositions as standalone player modules via the `?comp-url`
 * import query. A demo authored as `src/demos/orbit.ts` (default-exporting a
 * `Composition`) is loaded into `<smoove-player src=…>` by importing
 * `"./orbit.ts?comp-url"` — the default export is the served URL of a *compiled,
 * self-contained* ESM module the browser can `import()` at runtime.
 *
 * Plain `?url` can't do this: it copies the raw `.ts` source verbatim to
 * `/assets/orbit-HASH.ts`, which the server labels `video/mp2t` (the MPEG
 * transport-stream extension) so the browser refuses it as a module — and even
 * with the right MIME it's untranspiled TS with bare `@smoove/core` imports.
 * `?comp-url` esbuild-bundles the demo instead (pulling in `@smoove/transitions`
 * and helpers) and emits real `.js`. Media, image and font imports are emitted
 * as their own hashed files in the assets folder, and the module points at them
 * (or at `compAssetBase`, when set). `@smoove/core` and `konva`
 * stay *external*, rewritten to `window.Smoove` / `window.SmooveKonva`, the globals
 * the standalone player pins, so the composition shares the player's single
 * core/konva instance rather than instantiating a second copy. In dev the query
 * delegates to Vite's `?url` (the dev server already transpiles `.ts` on
 * request), so only the production build changes.
 */
export interface SmooveOptions {
  /** Which modules are treated as registry files. Default: `*registry.{ts,tsx,js,jsx}`. */
  include?: RegExp;
  /**
   * Asset imports matching this extension set resolve to an absolute filesystem
   * path in the SSR build (instead of a Vite URL), so the server renderer can
   * read them. The client build is unaffected. Pass a custom RegExp to widen or
   * narrow the set; default covers common video, audio, image, and font
   * extensions. The `?url` query (used by font imports) is stripped before the
   * test, so `./font.woff2?url` matches.
   */
  serverAssets?: RegExp;
  /**
   * Mount the agent bridge (`@smoove/agent`) on the dev server, so a coding
   * agent can ask the open studio tab for its status, seek it, and take
   * snapshots. Development only; production builds never include it. It writes
   * `.smoove/agent.json` (the URL and a per-run token) in the project root.
   * Default `true`.
   */
  agent?: boolean;
  /**
   * The project root, when it isn't Vite's `root` (the studio preset runs Vite
   * from a hidden app folder). The agent bridge writes `.smoove/` here, and
   * source tags are relative to it. Default: Vite's resolved `root`.
   */
  root?: string;
  /**
   * Where `?comp-url` modules load their media from in a production build.
   * The media files a composition imports are always written to the build's
   * assets folder; by default the module requests them from Vite's `base`
   * (`/assets/clip-HASH.mp4`). Set this to a URL that mirrors the build output,
   * such as a storage bucket, and the module requests
   * `<compAssetBase>/assets/clip-HASH.mp4` instead. Dev is unaffected.
   */
  compAssetBase?: string;
}

const DEFAULT_SERVER_ASSETS =
  /\.(?:mp4|webm|mov|m4v|mkv|mp3|wav|ogg|m4a|aac|flac|png|jpe?g|webp|avif|gif|woff2?|ttf|otf)$/i;

// biome-ignore lint/suspicious/noExplicitAny: ESTree nodes are walked structurally.
type AnyNode = any;

export function smoove(options: SmooveOptions = {}): Plugin {
  const include = options.include ?? /registry\.(?:t|j)sx?$/;
  const serverAssets = options.serverAssets ?? DEFAULT_SERVER_ASSETS;

  let isBuild = false;
  let root = process.cwd();
  let base = "/";
  let assetsDir = "assets";
  // Media files already emitted this build: demos that share a file emit it once.
  const emittedMedia = new Set<string>();

  return {
    name: "smoove",
    enforce: "pre",
    configResolved(config: ResolvedConfig) {
      isBuild = config.command === "build";
      root = options.root ?? config.root;
      base = config.base;
      assetsDir = config.build.assetsDir;
    },
    buildStart() {
      emittedMedia.clear();
    },
    configureServer(server) {
      if (options.agent !== false) mountAgentBridge(server, root);
    },
    resolveId(id) {
      // Dev only: the helper source-tagged files import (see source-tags.ts).
      if (id === SOURCE_MODULE && !isBuild) return `\0${SOURCE_MODULE}`;
      return null;
    },
    async load(id, loadOptions) {
      if (id === `\0${SOURCE_MODULE}`) return SOURCE_MODULE_CODE;

      // `X.ts?comp-url` → the served URL of a compiled standalone player module.
      if (queryFlags(id).includes("comp-url")) {
        const compFile = id.split("?")[0] ?? id;
        if (!isBuild) {
          // Dev: the dev server already transpiles `.ts` and resolves bare
          // imports against the shared graph, so hand off to Vite's `?url`.
          return `export { default } from ${JSON.stringify(`${compFile}?url`)};`;
        }
        // A framework build (e.g. React Router) runs separate client and SSR
        // passes. Resolve to a stable public URL both agree on — deriving the
        // filename from a content hash we compute ourselves (not Rollup's
        // `import.meta.ROLLUP_FILE_URL`, which points at a `file://` path in the
        // server build) — and only *emit* the file from the client pass.
        const assetBase = options.compAssetBase
          ? `${options.compAssetBase.replace(/\/+$/, "")}/`
          : base;
        const { code: source, media } = await compileComposition(
          compFile,
          `${assetBase}${assetsDir}/`,
        );
        const fileName = `${assetsDir}/${baseName(compFile)}-${contentHash(source)}.js`;
        const envName = (this as { environment?: { name?: string } }).environment?.name;
        const isSsr = loadOptions?.ssr === true || (envName != null && envName !== "client");
        if (!isSsr) {
          this.emitFile({ type: "asset", fileName, source });
          for (const file of media) {
            const mediaName = `${assetsDir}/${file.name}`;
            if (emittedMedia.has(mediaName)) continue;
            emittedMedia.add(mediaName);
            this.emitFile({ type: "asset", fileName: mediaName, source: file.contents });
          }
        }
        return `export default ${JSON.stringify(base + fileName)};`;
      }

      const file = id.split("?")[0] ?? id;
      if (!serverAssets.test(file)) return null;
      // Only the server (SSR) sees a filesystem path — the client keeps the URL.
      // Support both the Environment API (Vite 6) and the legacy `ssr` flag.
      const envName = (this as { environment?: { name?: string } }).environment?.name;
      const ssr = loadOptions?.ssr === true || (envName != null && envName !== "client");
      if (!ssr) return null;
      return `export default ${JSON.stringify(file)};`;
    },
    async transform(code, id) {
      const file = id.split("?")[0] ?? id;
      if (include.test(file) && code.includes("defineRegistry")) {
        const out = await registryTransform.call(this, code, file);
        if (out) return out;
      }
      // Dev only, and only with the agent bridge: tag where each node was
      // created, for the studio's marks (`smoove context`).
      if (!isBuild && options.agent !== false) return tagSources(code, id, root);
      return null;
    },
  };

  async function registryTransform(
    this: { parse: (code: string) => unknown },
    code: string,
    file: string,
  ): Promise<{ code: string; map: null } | null> {
    // Parse a type-stripped copy (acorn can't read TS); edits apply to `code`.
    let program: AnyNode;
    try {
      const js = await toJs(code, file);
      program = this.parse(js) as AnyNode;
    } catch {
      return null;
    }

    // Only act on a module whose default export is `defineRegistry([...])`.
    // (Gating on the call — not the filename — keeps us off the studio's own
    // `define-registry.js`, which also ends in "registry".)
    const array = registryArray(program);
    if (!array) return null;

    const specs = entrySpecs(array, defaultImports(program));
    return { code: buildOutput(code, specs), map: null };
  }
}

/** Alias under the name the framework is marketed with. */
export const reactMotionStudio = smoove;
export default smoove;

// ---------------------------------------------------------------- internals

/**
 * Mount the agent bridge ahead of Vite's own middleware, write the discovery
 * file once the server listens, and remove it when the server closes.
 */
function mountAgentBridge(server: ViteDevServer, root: string): void {
  const bridge = createAgentBridge({ root });
  server.middlewares.use(bridge.handle);

  const http = server.httpServer;
  if (http) {
    const onListening = (): void => {
      const addr = http.address();
      if (!addr || typeof addr !== "object") return;
      const proto = server.config.server.https ? "https" : "http";
      bridge.listening(`${proto}://localhost:${addr.port}${server.config.base}`);
    };
    if (http.listening) onListening();
    else http.once("listening", onListening);
    http.once("close", () => bridge.close());
  }

  // A source edit holds agent requests for a moment, so a snapshot taken right
  // after it waits for the hot update. The bridge's own `.smoove/` writes don't.
  const own = `${sep}.smoove${sep}`;
  const onChange = (file: string): void => {
    if (!file.includes(own)) bridge.fileChanged();
  };
  server.watcher.on("change", onChange);
  server.watcher.on("add", onChange);
  server.watcher.on("unlink", onChange);
}

/** The `&`-separated flags of an id's query string (`a.ts?x&y` → `["x", "y"]`). */
function queryFlags(id: string): string[] {
  const q = id.split("?")[1];
  return q ? q.split("&") : [];
}

/** Short content hash for a deterministic, cache-busting asset filename. */
function contentHash(source: string): string {
  return createHash("sha256").update(source).digest("hex").slice(0, 8);
}

/** `/abs/demos/orbit.ts` → `orbit`. */
function baseName(file: string): string {
  const stem = file.slice(file.lastIndexOf("/") + 1);
  const dot = stem.lastIndexOf(".");
  return dot > 0 ? stem.slice(0, dot) : stem;
}

/** Media/font/image extensions esbuild copies out as hashed files. Inlining
    them as data URLs made the module a third bigger than the media itself,
    defeated caching, and blocked the byte-range requests video playback uses. */
const COMP_MEDIA_EXTENSIONS = [
  ".mp4",
  ".webm",
  ".mov",
  ".m4v",
  ".mkv",
  ".mp3",
  ".wav",
  ".ogg",
  ".m4a",
  ".aac",
  ".flac",
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".avif",
  ".gif",
  ".svg",
  ".woff2",
  ".woff",
  ".ttf",
  ".otf",
];
const COMP_FILE_LOADERS = Object.fromEntries(
  COMP_MEDIA_EXTENSIONS.map((ext) => [ext, "file" as const]),
);

/** A compiled composition module and the media files it references. */
interface CompiledComposition {
  code: string;
  media: { name: string; contents: Uint8Array }[];
}

/**
 * The player's Konva, in generated code. `window.Konva` can be the page's own
 * copy, so it is only for players from before `window.SmooveKonva`.
 */
const PLAYER_KONVA = "(window.SmooveKonva ?? window.Konva)";

/** What each of Konva's own modules has on the player's Konva, by the path under `konva/lib/`. */
const KONVA_MODULES: Record<string, string[]> = {
  Animation: ["Animation"],
  Canvas: ["Canvas"],
  Container: ["Container"],
  Context: ["Context"],
  DragAndDrop: ["DD"],
  FastLayer: ["FastLayer"],
  Group: ["Group"],
  Layer: ["Layer"],
  Node: ["Node"],
  Shape: ["Shape", "shapes"],
  Stage: ["Stage", "stages"],
  Tween: ["Easings", "Tween"],
  Util: ["Transform", "Util"],
  "shapes/Label": ["Label", "Tag"],
};
for (const name of [
  "Arc",
  "Arrow",
  "Circle",
  "Ellipse",
  "Image",
  "Line",
  "Path",
  "Rect",
  "RegularPolygon",
  "Ring",
  "Sprite",
  "Star",
  "Text",
  "TextPath",
  "Transformer",
  "Wedge",
]) {
  KONVA_MODULES[`shapes/${name}`] = [name];
}

/** The filters, which are on `Konva.Filters`. */
const KONVA_FILTERS = new Set([
  "Blur",
  "Brighten",
  "Brightness",
  "Contrast",
  "Emboss",
  "Enhance",
  "Grayscale",
  "HSL",
  "HSV",
  "Invert",
  "Kaleidoscope",
  "Mask",
  "Noise",
  "Pixelate",
  "Posterize",
  "RGB",
  "RGBA",
  "Sepia",
  "Solarize",
  "Threshold",
]);

/** The body of a module that reads `konva/lib/<name>` off the player's Konva, or null. */
function konvaModule(name: string): string | null {
  if (name === "index") return `export default ${PLAYER_KONVA};`;
  if (name === "Core" || name === "Global") {
    return `export const Konva = ${PLAYER_KONVA};\nexport default Konva;`;
  }
  const filter = /^filters\/(.+)$/.exec(name)?.[1];
  if (filter !== undefined) {
    return KONVA_FILTERS.has(filter)
      ? `export const ${filter} = ${PLAYER_KONVA}.Filters.${filter};`
      : null;
  }
  if (!Object.hasOwn(KONVA_MODULES, name)) return null;
  const names = KONVA_MODULES[name] ?? [];
  return names.map((key) => `export const ${key} = ${PLAYER_KONVA}.${key};`).join("\n");
}

/**
 * Rewrites `@smoove/core` and `konva` to the globals the standalone player pins
 * (`window.Smoove` / `window.SmooveKonva`), keeping them out of the bundle so the
 * composition shares the player's single core/konva instance. A CommonJS body
 * (`module.exports = …`) lets esbuild's interop satisfy default, named
 * and namespace imports alike.
 *
 * smoove packages import single classes (`konva/lib/shapes/Image.js`). Those
 * modules get ES exports instead, so importing a name the player's Konva
 * doesn't have fails the build. A module with nothing on it fails too:
 * bundling the real one would load a second Konva next to the player's.
 */
const smooveGlobals: EsbuildPlugin = {
  name: "smoove-window-globals",
  setup(build) {
    build.onResolve({ filter: /^(?:@smoove\/core|konva)$/ }, (a) => ({
      path: a.path,
      namespace: "smoove-global",
    }));
    build.onLoad({ filter: /.*/, namespace: "smoove-global" }, (a) => ({
      contents: `module.exports = ${a.path === "konva" ? PLAYER_KONVA : "window.Smoove"};`,
      loader: "js",
    }));

    build.onResolve({ filter: /^konva\/lib\// }, (a) => ({
      path: a.path,
      namespace: "smoove-konva-module",
    }));
    build.onLoad({ filter: /.*/, namespace: "smoove-konva-module" }, (a) => {
      const name = a.path.replace(/^konva\/lib\//, "").replace(/\.js$/, "");
      const contents = konvaModule(name);
      if (contents !== null) return { contents, loader: "js" };
      return {
        errors: [
          {
            text: `[smoove] "${a.path}" can't be used in a ?comp-url composition: the player's Konva doesn't have it.`,
          },
        ],
      };
    });
  },
};

/**
 * esbuild-bundle a demo into a standalone ESM module (see `?comp-url`). Media
 * imports become `<publicPath><name>-<hash>.<ext>` URLs; the files themselves
 * come back in `media` for the caller to emit.
 */
async function compileComposition(file: string, publicPath: string): Promise<CompiledComposition> {
  // esbuild needs an output folder to lay out the copied files; with
  // `write: false` nothing is written, and only the basenames are used.
  const outdir = "/__smoove_comp__";
  const result = await esbuildBuild({
    entryPoints: [file],
    bundle: true,
    format: "esm",
    target: "es2022",
    platform: "browser",
    write: false,
    logLevel: "silent",
    loader: COMP_FILE_LOADERS,
    outdir,
    entryNames: "[name]",
    assetNames: "[name]-[hash]",
    publicPath,
    plugins: [smooveGlobals],
  });
  const files = result.outputFiles ?? [];
  const entry = files.find((f) => f.path.endsWith(".js"));
  if (entry == null) throw new Error(`[smoove] ?comp-url produced no output for ${file}`);
  const media = files
    .filter((f) => f !== entry)
    .map((f) => ({ name: f.path.slice(f.path.lastIndexOf("/") + 1), contents: f.contents }));
  return { code: entry.text, media };
}

async function toJs(code: string, filename: string): Promise<string> {
  const loader = /\.(?:tsx|jsx)$/.test(filename) ? "tsx" : "ts";
  // jsx: "transform" → React.createElement calls, which acorn can parse (we only
  // parse, never run this output), so JSX in a registry won't choke the parser.
  const out = await transformWithEsbuild(code, filename, {
    loader,
    jsx: "transform",
    sourcemap: false,
  });
  return out.code;
}

/** The array literal of a module whose default export is `defineRegistry([...])`,
    or null if this module isn't a registry. */
function registryArray(program: AnyNode): AnyNode | null {
  for (const stmt of program.body ?? []) {
    if (stmt.type !== "ExportDefaultDeclaration") continue;
    const d = stmt.declaration;
    if (
      d?.type === "CallExpression" &&
      d.callee?.type === "Identifier" &&
      d.callee.name === "defineRegistry" &&
      d.arguments?.[0]?.type === "ArrayExpression"
    ) {
      return d.arguments[0];
    }
  }
  return null;
}

/** Map of default-import local name → import source. */
function defaultImports(program: AnyNode): Map<string, string> {
  const imports = new Map<string, string>();
  for (const stmt of program.body ?? []) {
    if (stmt.type !== "ImportDeclaration") continue;
    const src = stmt.source?.value;
    if (typeof src !== "string") continue;
    for (const spec of stmt.specifiers ?? []) {
      if (spec.type === "ImportDefaultSpecifier" && spec.local?.name) {
        imports.set(spec.local.name, src);
      }
    }
  }
  return imports;
}

/**
 * The import specifiers of the entries in `defineRegistry([...])`. Each array
 * element is expected to be a default-imported identifier (a demo's `index.ts`);
 * its import source is what we wire HMR against.
 */
function entrySpecs(array: AnyNode, imports: Map<string, string>): string[] {
  const specs: string[] = [];
  for (const el of array.elements ?? []) {
    if (el?.type === "Identifier" && imports.has(el.name)) {
      const src = imports.get(el.name);
      if (src && !specs.includes(src)) specs.push(src);
    }
  }
  return specs;
}

function buildOutput(code: string, specs: string[]): string {
  const REG = "__km_registry";
  // Name the default export so the appended code can reference it.
  const named = code.replace(/export\s+default\s+/, `const ${REG} = `);

  const lines = [named, "", "/* @smoove/vite — injected HMR */", `export default ${REG};`];

  if (specs.length > 0) {
    lines.push(
      "if (import.meta.hot) {",
      `  import.meta.hot.accept(${JSON.stringify(specs)}, (__mods) => {`,
      "    for (const __m of __mods) {",
      "      const __e = __m && __m.default;",
      `      if (__e && __e.id) ${REG}.update(__e.id, __e.composition, __e.checks, __e);`,
      "    }",
      "  });",
      "}",
    );
  }

  return lines.join("\n");
}
