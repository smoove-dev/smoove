import "./register.js";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { inspect } from "node:util";
import { Audio, Video } from "@smoove/media";
import { afterAll, beforeAll, describe, expect, it, type onTestFinished, vi } from "vitest";
import { mixAudio } from "./audio-mix.js";
import { renderComposition, renderFrames, renderStill } from "./index.js";
import { MediaInput } from "./media-input-source.js";
import { type FlakyServer, flakyServer } from "./test/flaky-server.js";
import { makeComp, writeWav } from "./test/media-fixtures.js";

const clip = fileURLToPath(new URL("../../docs/src/demos/assets/sync-test-1.mp4", import.meta.url));
/**
 * Enough to load the clip and draw its first frames, but not to read all of it. Every
 * frame before the end is a decoded 1080p frame, so more makes these tests slow in CI.
 */
const SOME = 384 * 1024;

const dir = mkdtempSync(join(tmpdir(), "smoove-lost-"));
const crash = vi.fn();

// Node exits on an unhandled rejection, so none of these may cause one.
beforeAll(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  process.on("unhandledRejection", crash);
});
afterAll(() => {
  process.off("unhandledRejection", crash);
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
  expect(crash).not.toHaveBeenCalled();
});

async function serve(file: string, finished: typeof onTestFinished): Promise<FlakyServer> {
  const server = await flakyServer(file);
  finished(() => server.close());
  return server;
}

const video = (src: string) => new Video({ src, width: 64, height: 48 });

// Most of the time goes to waiting between tries, so wait for all of them at once.
describe.concurrent("media on a server that is gone", () => {
  it("fails the frame when the server can't be reached", async ({ onTestFinished }) => {
    const server = await serve(clip, onTestFinished);
    server.fail = "drop";
    const comp = makeComp(video(server.url), 5);
    await expect(renderStill(comp, { frame: 5 })).rejects.toThrow(`can't read ${server.url}`);
    expect(server.requests).toBe(4);
    await renderStill(comp, { frame: 0 });
  });

  it("fails at once on a missing file", async ({ onTestFinished }) => {
    const server = await serve(clip, onTestFinished);
    server.fail = 404;
    await expect(renderStill(makeComp(video(server.url)), { frame: 0 })).rejects.toThrow("404");
    expect(server.requests).toBe(1);
  });

  it.for(["drop", 503] as const)("fails a render whose server goes away (%s)", async (how, {
    onTestFinished,
  }) => {
    const server = await serve(clip, onTestFinished);
    server.failAfter(SOME, how);
    const comp = makeComp(video(server.url), 0, 600);
    let frames = 0;
    const render = async () => {
      for await (const _ of renderFrames(comp)) frames++;
    };
    await expect(render()).rejects.toThrow(`can't read ${server.url}`);
    expect(frames).toBeGreaterThan(0);

    // The same frame again must not pass with the picture that was left over.
    await expect(comp.renderFrame(frames)).rejects.toThrow(`can't read ${server.url}`);

    // Once the server is back, so is the frame.
    server.failAfter(Number.POSITIVE_INFINITY, how);
    server.fail = null;
    const recovered = await renderStill(comp, { frame: frames });
    const local = await renderStill(makeComp(video(clip), 0, 600), { frame: frames });
    expect(recovered.equals(local)).toBe(true);
  });

  it("survives a server that is only gone for a moment", async ({ onTestFinished }) => {
    const server = await serve(clip, onTestFinished);
    server.fail = 503;
    setTimeout(() => {
      server.fail = null;
    }, 700);
    await renderStill(makeComp(video(server.url)), { frame: 0 });
  });

  it("stops asking a lost server once nothing waits for it", async ({ onTestFinished }) => {
    const server = await serve(clip, onTestFinished);
    const comp = makeComp(video(server.url), 0, 600);
    await comp.renderFrame(0);
    server.fail = "drop";
    await expect(comp.renderFrame(500)).rejects.toThrow(`can't read ${server.url}`);
    const { requests } = server;
    await new Promise((resolve) => setTimeout(resolve, 3000));
    expect(server.requests).toBe(requests);
  });

  it("fails the export when a sound's server can't be reached", async ({ onTestFinished }) => {
    const wav = join(dir, "tone.wav");
    writeWav(wav, 1);
    const server = await serve(wav, onTestFinished);
    server.fail = "drop";
    const comp = makeComp(new Audio({ src: server.url }));
    await expect(renderComposition(comp, { output: join(dir, "out.mp4") })).rejects.toThrow(
      `can't read ${server.url}`,
    );
  });

  it("fails the mix when a sound's server goes away", async ({ onTestFinished }) => {
    const wav = join(dir, "long.wav");
    writeWav(wav, 120);
    const server = await serve(wav, onTestFinished);
    server.failAfter(SOME, "drop");
    const sound = {
      id: "a",
      src: server.url,
      startFrame: 0,
      endFrame: 3599,
      mediaInSeconds: 0,
      playbackRate: 1,
      volume: 1,
    };
    await expect(mixAudio([sound], 30, 120)).rejects.toThrow(`can't read ${server.url}`);
  });

  it("finishes when connections drop but data keeps coming", async ({ onTestFinished }) => {
    const server = await serve(clip, onTestFinished);
    const comp = makeComp(video(server.url), 0, 600);
    await comp.renderFrame(0);
    const { requests } = server;
    // The seek alone needs more than 4 of these. The first frame's read can still be
    // running too, but how much of it is left depends on timing.
    server.dropEvery = 32 * 1024;
    const flaky = await renderStill(comp, { frame: 500 });
    expect(server.requests - requests).toBeGreaterThan(4);
    const local = await renderStill(makeComp(video(clip), 0, 600), { frame: 500 });
    expect(flaky.equals(local)).toBe(true);
  });

  it("fails when connections drop and always start over", async ({ onTestFinished }) => {
    const server = await serve(clip, onTestFinished);
    server.ranges = false;
    server.dropEvery = 128 * 1024;
    const comp = makeComp(video(server.url), 0, 600);
    await expect(comp.renderFrame(500)).rejects.toThrow(`can't read ${server.url}`);
  });

  it("loads the video again once the server is back", async ({ onTestFinished }) => {
    const server = await serve(clip, onTestFinished);
    server.fail = 404;
    const comp = makeComp(video(server.url));
    await expect(renderStill(comp, { frame: 5 })).rejects.toThrow("404");
    server.fail = null;
    const recovered = await renderStill(comp, { frame: 5 });
    expect(recovered.equals(await renderStill(makeComp(video(clip)), { frame: 5 }))).toBe(true);
  });

  it("keeps passwords and signatures out of the error", async ({ onTestFinished }) => {
    const server = await serve(clip, onTestFinished);
    server.fail = 403;
    const secret = [
      `${server.url}?sig=SECRET#SECRET`,
      `${server.url}/my clip.mp4?sig=SECRET`,
      `${server.url.replace("//", "//user:SECRET@")}?sig=SECRET`,
    ];
    for (const src of secret) {
      const err = await renderStill(makeComp(video(src)), { frame: 0 }).catch((e: unknown) => e);
      expect(inspect(err)).toContain(server.url);
      expect(inspect(err)).not.toContain("SECRET");
    }
    // The last URL never gets sent: `fetch` refuses one with a password in it.
    expect(server.requests).toBe(2);
  });

  it("keeps the address of a broken redirect out of the error", async ({ onTestFinished }) => {
    const server = await serve(clip, onTestFinished);
    server.redirect = "http://[bad?sig=SECRET";
    const frame = renderStill(makeComp(video(server.url)), { frame: 0 });
    const err = await frame.catch((e: unknown) => e);
    expect(inspect(err)).toContain(`can't read ${server.url}: fetch failed (Invalid URL)`);
    expect(inspect(err)).not.toContain("SECRET");
    expect(server.requests).toBe(1);
  });

  it.for([
    // [src, what the error calls it]
    [" https://host/a.mp4?sig=SECRET", " https://host/a.mp4?..."],
    [" https://host/my clip.mp4?sig=SECRET", " https://host/my clip.mp4?..."],
    ["//host/a.mp4?sig=SECRET", "//host/a.mp4?..."],
    ["//host/a.mp4#SECRET", "//host/a.mp4#..."],
    ["rtsp://user:SECRET@cam/a.mp4", "rtsp://...cam/a.mp4"],
    ["rtsp://user:SEC@RET@cam/a.mp4", "rtsp://...cam/a.mp4"],
    ["http://a b/media.mp4?sig=SECRET", "http://a b/media.mp4?..."],
    ["http://user:SECRET@a b/media.mp4", "http://...a b/media.mp4"],
    ["http://user:SECRET/more@host/media.mp4", "http://...host/media.mp4"],
    ["http://user:SECRET pass@[bad/media.mp4", "http://...[bad/media.mp4"],
    ["rtsp://u:SECRET@h/a$&b$$.mp4", "rtsp://...h/a$&b$$.mp4"],
    ["rtsp://u:SECRET@h/a\0.mp4", "rtsp://...h/a\0.mp4"],
    ["blob:http://u:SECRET@host/a.mp4", "blob:http://host/a.mp4"],
    ["\u200bhttps://host/a.mp4?sig=SECRET", "\u200bhttps://host/a.mp4"],
    [
      `data:video/mp4;base64,${"A".repeat(40)}SECRET`,
      "data:video/mp4;base64,AAAAAAAAAAAAAAAAAA...",
    ],
    // It could be the end of a password or of a signature, so neither side is safe.
    ["http://user:SECRET?more@host/media.mp4", "http://..."],
    ["http://a b/media.mp4?sig=more@SECRET", "http://..."],
  ] as const)("names %j without its secrets", async ([src, name]) => {
    const err = await renderStill(makeComp(video(src)), { frame: 0 }).catch((e: unknown) => e);
    expect((err as Error).message).toContain(`can't read ${name}: `);
    expect(inspect(err)).not.toMatch(/SEC|RET|more/);
  });

  it("repeats a missing local path as it is, and keeps the cause", async () => {
    const src = "/no/a$$b$&.mp4";
    const err = await renderStill(makeComp(video(src)), { frame: 0 }).catch((e: unknown) => e);
    expect((err as Error).message).toContain(`open '${src}'`);
    expect((err as Error).cause).toMatchObject({ code: "ENOENT" });
  });

  it("keeps the secrets of a playlist's segments out of the error", async () => {
    const list = join(dir, "list.m3u8");
    const segment = "rtsp://u:SECRET@h/seg.ts?sig=SECRET";
    writeFileSync(
      list,
      `#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:2\n#EXTINF:2,\n${segment}\n#EXT-X-ENDLIST\n`,
    );
    const err = await renderStill(makeComp(video(list)), { frame: 0 }).catch((e: unknown) => e);
    expect(inspect(err)).toContain("seg.ts");
    expect(inspect(err)).not.toContain("SECRET");
  });

  it.for([
    "/tmp/what?/me@home #1.mp4",
    "a@b?.mp4",
    "C:\\clips\\me@home.mp4",
    "file:///clips/me@home.mp4",
  ])("shows the whole local path %s", (src) => {
    const media = new MediaInput(src);
    expect(media.name).toBe(src);
    media.dispose();
  });

  // Not with a damaged file: the FFmpeg decoder then also rejects where nobody can catch it.
  it("names the file when reading it fails for another reason", async () => {
    const media = new MediaInput(clip);
    const reading = Promise.reject(new Error("Invalid data found"));
    await expect(media.wait(reading)).rejects.toThrow(
      `[smoove] can't read ${clip}: Invalid data found`,
    );
    media.dispose();
  });

  it.for([
    ["a blocked port", "http://127.0.0.1:9/media", /: fetch failed \(bad port\)$/],
    ["a URL that isn't valid", "http://a b/media?sig=1", "isn't valid"],
    ["a password in the URL", "http://user:pass@127.0.0.1/media", "username or password"],
  ])("fails at once on %s", async ([, src, reason]) => {
    const started = Date.now();
    await expect(renderStill(makeComp(video(src)), { frame: 0 })).rejects.toThrow(reason);
    expect(Date.now() - started).toBeLessThan(400); // the first retry waits longer
  });
});
