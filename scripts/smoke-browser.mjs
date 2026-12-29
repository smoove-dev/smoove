#!/usr/bin/env node
// Check that @smoove/core bundles for the browser in an app with no smoove
// setup: pack it, install the tarball in an empty Vite app (no config, no
// lockfile, so dependency ranges resolve the way they do for a user), build,
// and run the result in headless Chrome.
//
// Running it matters as much as building it. When a dependency imports a Node
// module, Vite 6 and 7 fail the build, but Vite 8 stubs the import, builds, and
// the page throws on load.
//
// It also checks what of Konva ends up in the bundle. One value import from
// "konva" anywhere in smoove adds every shape and filter to every app.
//
// Needs built packages (`pnpm build`) and Chrome (SMOOVE_BROWSER to name one).
import { execFile, spawn, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);

const VITE_MAJORS = [6, 7, 8];
const TIMEOUT_MS = 30_000;
const EXPECTED = "ok: flex-end at 270";

const packages = fileURLToPath(new URL("../packages", import.meta.url));
const tmp = mkdtempSync(join(tmpdir(), "smoove-browser-"));

const MAIN = `
import { Composition, Flex, Rect, Sequence } from "@smoove/core";
const comp = new Composition({
  id: "smoke", container: "stage", width: 320, height: 180, fps: 30, durationInFrames: 30,
});
const seq = new Sequence({ from: 0, durationInFrames: 30 });
comp.add(seq);
const row = new Flex({ width: 320, height: 180, justifyContent: "flex-end" });
const box = new Rect({ width: 50, height: 40, fill: "red" });
row.add(box);
seq.add(row);
comp.setFrame(0);
document.getElementById("result").textContent = "ok: flex-end at " + box.x();
`;

/** The shapes MAIN needs. Any other means shapes stopped being tree-shaken. */
const MAIN_SHAPES = ["Rect.js"];

/** Every package that runs in the browser, so none brings all of Konva back. */
const BROWSER_PACKAGES = ["core", "media", "code", "lottie", "transitions", "effects", "player"];
const EVERYTHING = `${BROWSER_PACKAGES.map((name) => `import * as ${name} from "@smoove/${name}";`).join("\n")}
globalThis.smoove = [${BROWSER_PACKAGES.join(", ")}];
document.getElementById("result").textContent = "ok: loaded";
`;

const HTML = `<!doctype html>
<div id="stage"></div>
<div id="result">the app did not run</div>
<script>
addEventListener("error", (e) => { document.getElementById("result").textContent = e.message; });
</script>
<script type="module" src="/main.js"></script>
`;

function findChrome() {
  const candidates = [
    process.env.SMOOVE_BROWSER,
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "google-chrome",
    "google-chrome-stable",
    "chromium",
    "chromium-browser",
  ];
  for (const bin of candidates) {
    if (bin && spawnSync(bin, ["--version"], { stdio: "ignore" }).status === 0) return bin;
  }
  throw new Error("No Chrome found. Install it, or set SMOOVE_BROWSER.");
}

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };

function serve(dir) {
  const server = createServer((req, res) => {
    const path = new URL(req.url, "http://localhost").pathname;
    const file = join(dir, path === "/" ? "index.html" : path);
    if (!existsSync(file)) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
    res.end(readFileSync(file));
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve({ server, port: server.address().port }));
  });
}

/** Load the built app and return what it wrote to `#result`. */
async function runInChrome(chrome, dist, profile) {
  const { server, port } = await serve(dist);
  try {
    const html = await new Promise((resolve, reject) => {
      const child = spawn(
        chrome,
        [
          "--headless",
          "--no-sandbox",
          "--disable-gpu",
          `--user-data-dir=${profile}`,
          "--virtual-time-budget=5000",
          "--dump-dom",
          `http://127.0.0.1:${port}/`,
        ],
        { stdio: ["ignore", "pipe", "ignore"], timeout: TIMEOUT_MS },
      );
      let out = "";
      child.stdout.on("data", (chunk) => {
        out += chunk;
      });
      child.on("error", reject);
      child.on("close", () => resolve(out));
    });
    return /<div id="result">([^<]*)<\/div>/.exec(html)?.[1] ?? "Chrome returned no page";
  } finally {
    server.close();
  }
}

/** The files of Konva that have code in the built app, e.g. `shapes/Rect.js`. */
function konvaFiles(dist) {
  const assets = join(dist, "assets");
  const maps = readdirSync(assets).filter((name) => name.endsWith(".js.map"));
  const files = maps
    .flatMap((name) => JSON.parse(readFileSync(join(assets, name), "utf8")).sources)
    .map((source) => /node_modules\/konva\/lib\/(.+)$/.exec(source)?.[1])
    .filter((file) => file !== undefined);
  // Every app has Konva's core, so finding none means this looks in the wrong place.
  if (!files.includes("Node.js")) throw new Error("found no Konva in the source maps");
  return files;
}

function checkKonva(dist, allowedShapes) {
  const files = konvaFiles(dist);
  // Only the full package has the transformer; smoove never uses it.
  if (files.some((file) => file === "_FullInternals.js" || file === "shapes/Transformer.js")) {
    throw new Error('the bundle has all of Konva: something imports a value from "konva"');
  }
  if (!allowedShapes) return;
  const extra = files
    .filter((file) => file.startsWith("shapes/"))
    .map((file) => file.slice("shapes/".length))
    .filter((file) => !allowedShapes.includes(file));
  if (extra.length > 0) {
    throw new Error(`the bundle has shapes the app doesn't use: ${extra.join(", ")}`);
  }
}

async function smoke({ name, major, tarballs, main, expected, shapes }, chrome) {
  const app = join(tmp, name);
  mkdirSync(app);
  writeFileSync(join(app, "package.json"), '{ "private": true, "type": "module" }\n');
  writeFileSync(join(app, "index.html"), HTML);
  writeFileSync(join(app, "main.js"), main);
  const opts = { cwd: app, encoding: "utf8" };
  await run(
    "npm",
    ["install", "--no-audit", "--no-fund", "--silent", ...tarballs, "konva@10", `vite@${major}`],
    opts,
  );
  const build = await run("npx", ["--no-install", "vite", "build", "--sourcemap"], opts).catch(
    (error) => {
      throw new Error(`the build failed:\n${error.stdout}${error.stderr}`);
    },
  );
  const log = `${build.stdout}${build.stderr}`;
  if (log.includes("externalized for browser")) {
    throw new Error(`the bundle reaches for a Node module:\n${log}`);
  }
  checkKonva(join(app, "dist"), shapes);
  const result = await runInChrome(chrome, join(app, "dist"), join(app, "chrome"));
  if (result !== expected) throw new Error(`in Chrome, expected "${expected}", got "${result}"`);
}

/** Pack a package the way it is published and return the tarball's path. */
async function pack(name) {
  // pnpm, because it writes real versions over `workspace:`.
  const { stdout } = await run("pnpm", ["pack", "--json", "--pack-destination", tmp], {
    cwd: join(packages, name),
    encoding: "utf8",
  });
  return JSON.parse(stdout).filename;
}

let failed = false;
try {
  const chrome = findChrome();
  const tarballs = await Promise.all(BROWSER_PACKAGES.map(pack));
  const apps = VITE_MAJORS.map((major) => ({
    name: `vite-${major}`,
    major,
    tarballs: tarballs.slice(0, 1),
    main: MAIN,
    expected: EXPECTED,
    shapes: MAIN_SHAPES,
  }));
  apps.push({
    name: "every-package",
    major: VITE_MAJORS.at(-1),
    tarballs,
    main: EVERYTHING,
    expected: "ok: loaded",
  });
  const results = await Promise.allSettled(apps.map((app) => smoke(app, chrome)));
  results.forEach((result, i) => {
    if (result.status === "fulfilled") {
      console.log(`✔ ${apps[i].name}: builds and runs`);
    } else {
      failed = true;
      console.error(`✘ ${apps[i].name}: ${result.reason.message}`);
    }
  });
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
if (failed) process.exit(1);
