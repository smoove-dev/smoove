#!/usr/bin/env node
// Check how <smoove-player> behaves inside someone else's page: load the built
// script-tag player in headless Chrome and run each entry of PAGES in a page of
// its own. The player's unit tests have no browser, so what needs one goes here.
//
// Needs built packages (`pnpm build`) and Chrome (SMOOVE_BROWSER to name one).
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const TIMEOUT_MS = 30_000;

/** A picture of one pixel. */
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==",
  "base64",
);

/**
 * `before` is a classic script that runs before the player loads, `body` is the
 * markup, and `test` is module code that runs after it and throws when something
 * is wrong. `equal` and `makeComp` (see HELPERS) are in scope in every test.
 */
const PAGES = [
  {
    name: "frameupdate stays on the player",
    body: `<smoove-player></smoove-player><div id="host"></div>`,
    test: `
      const inner = document.createElement("smoove-player");
      host.attachShadow({ mode: "open" }).append(inner);
      const outer = document.querySelector("smoove-player");
      const seen = { document: 0, host: 0, outer: 0, inner: 0 };
      outer.composition = makeComp();
      inner.composition = makeComp();
      document.addEventListener("frameupdate", () => seen.document++);
      host.addEventListener("frameupdate", () => seen.host++);
      outer.addEventListener("frameupdate", () => seen.outer++);
      inner.addEventListener("frameupdate", () => seen.inner++);
      outer.seekTo(10);
      inner.seekTo(10);
      equal(JSON.stringify(seen), '{"document":0,"host":0,"outer":1,"inner":1}', "frameupdate");
    `,
  },
  {
    name: "other events still bubble",
    body: `<smoove-player></smoove-player>`,
    test: `
      let seeked = 0;
      document.addEventListener("seeked", () => seeked++);
      const player = document.querySelector("smoove-player");
      player.composition = makeComp();
      player.seekTo(10);
      equal(seeked, 1, "seeked on the document");
    `,
  },
  // Real fullscreen needs a click, so these pages fake `fullscreenElement`.
  {
    name: "one fullscreen change sends one event",
    body: `<smoove-player></smoove-player><div id="other"></div>`,
    test: `
      const player = document.querySelector("smoove-player");
      const change = fakeFullscreen(document);
      const sent = [];
      let onDocument = 0;
      player.addEventListener("fullscreenchange", (e) => sent.push(e.detail));
      document.addEventListener("fullscreenchange", () => onDocument++);
      change(other);
      equal(JSON.stringify(sent), "[]", "events when something else goes fullscreen");
      change(player);
      equal(JSON.stringify(sent), '[{"isFullscreen":true}]', "events after entering");
      equal(onDocument, 2, "events on the document");
      change(other);
      change(other);
      equal(JSON.stringify(sent), '[{"isFullscreen":true},{"isFullscreen":false}]', "events after leaving");
    `,
  },
  {
    name: "fullscreen works in a shadow root",
    body: `<div id="host"></div>`,
    test: `
      const player = document.createElement("smoove-player");
      const root = host.attachShadow({ mode: "open" });
      root.append(player);
      let sent = 0;
      let left = 0;
      document.exitFullscreen = async () => void left++;
      player.addEventListener("fullscreenchange", () => sent++);
      fakeFullscreen(root)(player);
      equal(player.isFullscreen(), true, "isFullscreen()");
      equal(player.hasAttribute("fullscreen"), true, "fullscreen attribute");
      equal(sent, 1, "events");
      player.toggleFullscreen();
      equal(left, 1, "calls to exitFullscreen");
    `,
  },
  {
    name: "a moved player forgets fullscreen",
    body: `<smoove-player></smoove-player>`,
    test: `
      const player = document.querySelector("smoove-player");
      const change = fakeFullscreen(document);
      change(player);
      equal(player.state.fullscreen.get(), true, "fullscreen before the move");
      player.remove();
      change(null);
      document.body.append(player);
      equal(player.state.fullscreen.get(), false, "fullscreen after the move");
      equal(player.hasAttribute("fullscreen"), false, "fullscreen attribute");
    `,
  },
  {
    name: "keeps the page's Konva",
    // `var`, because a global made that way can't be deleted.
    before: `
      var Konva = { mine: true };
      window.logged = [];
      console.error = (...args) => logged.push(args.join(" "));
    `,
    body: `<smoove-player></smoove-player>`,
    test: `
      equal(window.Konva.mine, true, "window.Konva is the page's");
      equal(typeof window.SmooveKonva?.Stage, "function", "SmooveKonva.Stage");
      equal(logged.join(), "", "errors logged");
      const comp = makeComp();
      equal(comp instanceof window.SmooveKonva.Stage, true, "one Konva for core and the player");
      document.querySelector("smoove-player").composition = comp;
      equal(document.querySelectorAll("smoove-player canvas").length, 1, "canvases");
    `,
  },
  {
    name: "sets Konva when the page has none",
    body: "",
    test: `equal(!!window.Konva && window.Konva === window.SmooveKonva, true, "same Konva");`,
  },
  {
    name: "is a labelled group",
    body: `
      <smoove-player aria-label="Intro"></smoove-player>
      <smoove-player role="region" aria-label="Intro"></smoove-player>
    `,
    test: `
      const [player, region] = document.querySelectorAll("smoove-player");
      equal(player.getAttribute("role"), "group", "role");
      equal(player.getAttribute("tabindex"), "0", "tabindex");
      const stage = player.querySelector(".smoove-player__stage");
      equal(stage.getAttribute("aria-hidden"), "true", "aria-hidden of the stage");
      equal(region.getAttribute("role"), "region", "the author's role");
    `,
  },
  {
    name: "a decorative player is not a tab stop",
    body: `
      <smoove-player aria-hidden="true"></smoove-player>
      <smoove-player aria-hidden="true" tabindex="-1"></smoove-player>
    `,
    test: `
      const [player, authored] = document.querySelectorAll("smoove-player");
      const tabs = () => [player, authored].map((p) => p.getAttribute("tabindex")).join();
      equal(tabs(), ",-1", "tabindex when hidden");
      for (const p of [player, authored]) p.removeAttribute("aria-hidden");
      equal(tabs(), "0,-1", "tabindex when shown");
      for (const p of [player, authored]) p.setAttribute("aria-hidden", "true");
      equal(tabs(), ",-1", "tabindex when hidden again");
    `,
  },
  {
    // A one-second composition whose image takes 1.5 seconds: it used to end first.
    name: "autoplay waits for a slow image",
    body: `<smoove-player autoplay></smoove-player>`,
    test: `
      const player = document.querySelector("smoove-player");
      const { comp, image } = makeImageComp("/slow.png");
      const events = record(player);
      player.composition = comp;
      equal(events.join(), "waiting", "events before the image");
      equal(player.state.buffering.get(), true, "state.buffering");
      equal(comp.getLayers()[0].visible(), true, "the scene is visible");
      let shown;
      player.addEventListener("play", () => (shown = !!image.findOne("Image").image()));
      await heard(player, "play");
      equal(shown, true, "the image is there when playback starts");
      equal(events.join(), "waiting,canplay,play", "events");
      equal(player.state.buffering.get(), false, "state.buffering after the wait");
    `,
  },
  {
    name: "a missing image doesn't stop playback",
    body: `<smoove-player autoplay></smoove-player>`,
    test: `
      const player = document.querySelector("smoove-player");
      const events = record(player);
      player.composition = makeImageComp("/missing.png").comp;
      await heard(player, "play");
      equal(events.join(), "waiting,canplay,play", "events");
    `,
  },
  {
    name: "canplay comes once when nothing has to load",
    body: `<smoove-player></smoove-player>`,
    test: `
      const player = document.querySelector("smoove-player");
      const events = record(player);
      let onDocument = 0;
      document.addEventListener("canplay", () => onDocument++);
      player.composition = makeComp();
      equal(events.join(), "canplay", "events");
      player.seekTo(10);
      equal(events.join(), "canplay", "events after a seek");
      equal(onDocument, 0, "canplay on the document");
      player.composition = makeComp();
      equal(events.join(), "canplay,canplay", "events after a second composition");
    `,
  },
  {
    name: "a second press cancels a start that waits",
    body: `<smoove-player controls></smoove-player>`,
    test: `
      const player = document.querySelector("smoove-player");
      const events = record(player);
      player.composition = makeImageComp("/slow.png").comp;
      const button = async () => {
        const toggle = player.querySelector("smoove-player-play-toggle-button");
        await toggle.updateComplete;
        return toggle.querySelector("button");
      };
      (await button()).click();
      equal(player.state.playPending.get(), true, "state.playPending");
      equal((await button()).getAttribute("aria-label"), "Pause", "label while it waits");
      (await button()).click();
      equal(player.state.playPending.get(), false, "state.playPending after the second press");
      equal((await button()).getAttribute("aria-label"), "Play", "label after the second press");
      await heard(player, "canplay");
      equal(player.isPlaying(), false, "isPlaying()");
      equal(events.join(), "waiting,canplay", "events");
    `,
  },
  {
    name: "seeking with the bar keeps a start that waits",
    body: `<smoove-player controls style="display: block; width: 320px; height: 180px"></smoove-player>`,
    test: `
      const player = document.querySelector("smoove-player");
      player.composition = makeImageComp("/slow.png").comp;
      const progress = player.querySelector("smoove-player-progress");
      await progress.updateComplete;
      player.play();
      progress.firstElementChild.dispatchEvent(new PointerEvent("pointerdown", { clientX: 0 }));
      equal(player.state.playPending.get(), false, "state.playPending during the drag");
      window.dispatchEvent(new PointerEvent("pointerup"));
      equal(player.state.playPending.get(), true, "state.playPending after the drag");
    `,
  },
  {
    name: "a removed player reports nothing, and waits again when it is back",
    body: `<smoove-player></smoove-player>`,
    test: `
      const player = document.querySelector("smoove-player");
      const events = record(player);
      player.composition = makeImageComp("/slow.png").comp;
      player.remove();
      equal(events.join(), "waiting", "events after the removal");
      document.body.append(player);
      equal(events.join(), "waiting,waiting", "events after the return");
      player.composition = null;
      equal(player.state.buffering.get(), false, "state.buffering without a composition");
    `,
  },
  {
    // 375 CSS pixels at a pixel ratio of 3, not the composition's 1280 times 3.
    // Read right away: the player sizes the canvas when it gets a composition, and
    // waiting for an animation frame can hang on Linux.
    name: "draws at its displayed size",
    body: `
      <div style="width: 375px">
        <smoove-player style="display: block; aspect-ratio: 16/9"></smoove-player>
      </div>
    `,
    test: `
      document.querySelector("smoove-player").composition = makeComp();
      const { width } = document.querySelector("smoove-player canvas");
      equal(Math.abs(width - 1125) <= 2, true, "canvas is " + width + " pixels wide, close to 1125");
    `,
  },
];

const HELPERS = `
function equal(actual, expected, what) {
  if (actual !== expected) throw new Error(what + ": expected " + expected + ", got " + actual);
}
function makeComp() {
  const { Circle, Composition, Rect, Sequence } = window.Smoove;
  const comp = new Composition({
    id: "smoke", width: 1280, height: 720, fps: 30, durationInFrames: 90, loop: true,
  });
  const seq = new Sequence({ from: 0, durationInFrames: 90 });
  comp.add(seq);
  seq.add(new Rect({ width: 1280, height: 720, fill: "white" }));
  const ball = new Circle({ x: 0, y: 360, radius: 80, fill: "red" });
  seq.add(ball);
  seq.register((frame) => ball.x(frame * 10));
  return comp;
}
/** One second long, and it shows only an image. */
function makeImageComp(src) {
  const { Composition, Image, Sequence } = window.Smoove;
  const comp = new Composition({
    id: "image", width: 320, height: 180, fps: 30, durationInFrames: 30,
  });
  const seq = new Sequence({ from: 0, durationInFrames: 30 });
  const image = new Image({ src, width: 320, height: 180 });
  seq.add(image);
  comp.add(seq);
  return { comp, image };
}
/** The names of the loading and playback events the player sends, as they come. */
function record(player) {
  const events = [];
  for (const type of ["waiting", "canplay", "play", "pause", "ended", "error"]) {
    player.addEventListener(type, () => events.push(type));
  }
  return events;
}
function heard(player, type) {
  return new Promise((resolve) => player.addEventListener(type, resolve, { once: true }));
}
/** Returns a function that makes \`element\` the fullscreen one in \`root\`. */
function fakeFullscreen(root) {
  let current = null;
  Object.defineProperty(root, "fullscreenElement", { configurable: true, get: () => current });
  return (element) => {
    current = element;
    document.dispatchEvent(new Event("fullscreenchange"));
  };
}
`;

const html = ({ before = "", body, test }) => `<!doctype html>
<div id="result">the page did not finish</div>
<script>
const report = (error) => {
  document.getElementById("result").textContent = error?.message ?? String(error);
  window.failed = true;
};
addEventListener("error", (e) => report(e.error ?? e.message));
addEventListener("unhandledrejection", (e) => report(e.reason));
</script>
<script>${before}</script>
${body}
<script type="module">
${HELPERS}
try {
  await import("/player.global.js");
  ${test}
  if (!window.failed) document.getElementById("result").textContent = "ok";
} catch (error) {
  report(error);
}
</script>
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

/** Serve the player, and each entry of PAGES at its index. */
function serve(player) {
  const server = createServer((req, res) => {
    if (req.url === "/player.global.js") {
      res.writeHead(200, { "content-type": "text/javascript" }).end(player);
      return;
    }
    if (req.url === "/slow.png") {
      setTimeout(() => res.writeHead(200, { "content-type": "image/png" }).end(PNG), 1500);
      return;
    }
    const page = PAGES[Number(req.url.slice(1))];
    if (!page) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(html(page));
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve(server));
  });
}

/** Load a page and return what it wrote to `#result`. */
async function runInChrome(chrome, url, profile) {
  const dom = await new Promise((resolve, reject) => {
    const child = spawn(
      chrome,
      [
        "--headless",
        "--no-sandbox",
        "--disable-gpu",
        "--force-device-scale-factor=3",
        `--user-data-dir=${profile}`,
        "--virtual-time-budget=5000",
        "--dump-dom",
        url,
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
  return /<div id="result">([^<]*)<\/div>/.exec(dom)?.[1] ?? "Chrome returned no page";
}

const bundle = fileURLToPath(new URL("../packages/player/dist/player.global.js", import.meta.url));
if (!existsSync(bundle)) throw new Error("The player isn't built. Run `pnpm build` first.");

const chrome = findChrome();
const tmp = mkdtempSync(join(tmpdir(), "smoove-player-"));
const server = await serve(readFileSync(bundle));
let failed = false;
try {
  const { port } = server.address();
  // A few at a time: every page is a Chrome of its own.
  const queue = [...PAGES.keys()];
  const results = [];
  const worker = async () => {
    for (let i = queue.shift(); i !== undefined; i = queue.shift()) {
      results[i] = await runInChrome(chrome, `http://127.0.0.1:${port}/${i}`, join(tmp, `${i}`));
    }
  };
  await Promise.all(Array.from({ length: 4 }, worker));
  for (const [i, { name }] of PAGES.entries()) {
    if (results[i] === "ok") {
      console.log(`✔ ${name}`);
    } else {
      failed = true;
      console.error(`✘ ${name}: ${results[i]}`);
    }
  }
} finally {
  server.close();
  rmSync(tmp, { recursive: true, force: true });
}
if (failed) process.exit(1);
