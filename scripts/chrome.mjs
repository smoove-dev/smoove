// Load a page in headless Chrome, for the smoke scripts.
import { spawn, spawnSync } from "node:child_process";

const TIMEOUT_MS = 30_000;
/** How long output may still come after Chrome is gone. */
const LAST_OUTPUT_MS = 500;

export function findChrome() {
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

/** End a Chrome that this script started, with every process it left behind. */
function end(child) {
  try {
    process.kill(-child.pid, "SIGKILL");
  } catch {
    // They are all gone already.
  }
}

const running = new Set();
process.on("exit", () => running.forEach(end));
// Each Chrome has a process group of its own, so Ctrl+C doesn't reach it.
for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => process.exit(1));

/** The page's DOM as Chrome prints it. Always settles, with "" when there is none. */
function dumpDom(chrome, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(chrome, args, { stdio: ["ignore", "pipe", "ignore"], detached: true });
    running.add(child);
    let out = "";
    let lastOutput;
    const settle = () => {
      clearTimeout(timeout);
      clearTimeout(lastOutput);
      end(child);
      running.delete(child);
      child.stdout.destroy();
      resolve(out);
    };
    const timeout = setTimeout(settle, TIMEOUT_MS);
    child.stdout.setEncoding("utf8").on("data", (chunk) => {
      out += chunk;
    });
    child.on("error", (error) => {
      clearTimeout(timeout);
      running.delete(child);
      reject(error);
    });
    // Not only on `close`: a process that Chrome leaves behind can hold the pipe open.
    child.on("exit", () => {
      lastOutput = setTimeout(settle, LAST_OUTPUT_MS);
    });
    child.on("close", settle);
  });
}

/**
 * Load a page and return what it wrote to `#result`. When Chrome returns no page
 * at all, it gets one more try.
 */
export async function runInChrome(chrome, url, profile, flags = []) {
  for (const attempt of [1, 2]) {
    const dom = await dumpDom(chrome, [
      "--headless",
      "--no-sandbox",
      "--disable-gpu",
      ...flags,
      `--user-data-dir=${profile}-${attempt}`,
      "--virtual-time-budget=5000",
      "--dump-dom",
      url,
    ]);
    const result = /<div id="result">([^<]*)<\/div>/.exec(dom)?.[1];
    if (result !== undefined) return result;
    if (attempt === 1) console.error(`Chrome returned no page for ${url}, trying once more`);
  }
  return "Chrome returned no page";
}
