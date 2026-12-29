import "./register.js";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { type AddressInfo, connect, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Flex, Image, Rect } from "@smoove/core";
import { Canvas } from "skia-canvas";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  type MockInstance,
  onTestFinished,
  vi,
} from "vitest";
import { loadImageNode } from "./image-loader.js";
import { renderComposition, renderFrames, renderStill, renderToStream } from "./index.js";
import { MediaInput } from "./media-input-source.js";
import { type FlakyServer, flakyServer } from "./test/flaky-server.js";
import { makeComp } from "./test/media-fixtures.js";

const dir = mkdtempSync(join(tmpdir(), "smoove-silent-image-"));
const png = join(dir, "noise.png");
const output = join(dir, "out.mp4");
const crash = vi.fn();
const usual = MediaInput.idleTimeout;
let log: MockInstance<typeof console.error>;

// Node exits on an unhandled rejection, so none of these may cause one.
beforeAll(() => {
  writeFileSync(png, noise(640, 480));
  log = vi.spyOn(console, "error").mockImplementation(() => {});
  process.on("unhandledRejection", crash);
});
beforeEach(() => void log.mockClear());
afterAll(async () => {
  await wait(50);
  process.off("unhandledRejection", crash);
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
  expect(crash).not.toHaveBeenCalled();
});

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const image = (src: string) => new Image({ src, width: 64, height: 48 });

/** A PNG that doesn't compress, so the server sends it in many chunks. */
function noise(width: number, height: number): Buffer {
  const canvas = new Canvas(width, height);
  const ctx = canvas.getContext("2d");
  const pixels = ctx.createImageData(width, height);
  let seed = 1;
  for (let i = 0; i < pixels.data.length; i++) {
    seed = (seed * 48271) % 2147483647;
    pixels.data[i] = i % 4 === 3 ? 255 : seed & 255;
  }
  ctx.putImageData(pixels, 0, 0);
  return canvas.toBufferSync("png");
}

async function serve(): Promise<FlakyServer> {
  const server = await flakyServer(png);
  onTestFinished(() => server.close());
  return server;
}

/** Give up on a silent server after `ms`, for one test. */
function idleTimeout(ms: number): void {
  MediaInput.idleTimeout = ms;
  onTestFinished(() => {
    MediaInput.idleTimeout = usual;
  });
}

const withImage = () => renderStill(makeComp(image(png)), { frame: 5 });
const withoutImage = () => renderStill(makeComp(), { frame: 5 });
const logged = () => log.mock.calls.map((args) => args.map(String).join(" "));

describe("an image server that goes silent", { timeout: 5000 }, () => {
  it("is given up when it never answers, and the frame is drawn without the image", async () => {
    idleTimeout(200);
    const server = await serve();
    server.fail = "silent";
    const frame = await renderStill(makeComp(image(`${server.url}?token=secret`)), { frame: 5 });
    expect(frame.equals(await withoutImage())).toBe(true);
    expect(logged()).toEqual([
      `[smoove] Image load failed: Error: [smoove] can't read ${server.url}: the server sent nothing for 0.2 seconds`,
    ]);
    expect(server.requests).toBe(1);
    await vi.waitFor(() => expect(server.open).toBe(0));
  });

  it("is given up when it stops in the middle of the image", async () => {
    idleTimeout(200);
    const server = await serve();
    server.failAfter(128 * 1024, "silent");
    const frame = await renderStill(makeComp(image(server.url)), { frame: 5 });
    expect(frame.equals(await withoutImage())).toBe(true);
    expect(logged()).toEqual([expect.stringContaining("the server sent nothing for 0.2 seconds")]);
    await vi.waitFor(() => expect(server.open).toBe(0));
  });

  it("is waited for when it is slow but keeps sending", async () => {
    idleTimeout(300);
    const server = await serve();
    server.pause = 60;
    const started = Date.now();
    const frame = await renderStill(makeComp(image(server.url)), { frame: 5 });
    expect(Date.now() - started).toBeGreaterThan(600);
    expect(frame.equals(await withImage())).toBe(true);
  });
});

// With the usual limit, so only the abort can end these in time.
describe("cancelling while the image server is silent", { timeout: 5000 }, () => {
  type Comp = ReturnType<typeof makeComp>;

  /** Abort once a request hangs, and check that it ends and isn't sent again. */
  async function cancel(server: FlakyServer, render: (signal: AbortSignal) => Promise<unknown>) {
    const ac = new AbortController();
    const done = expect(render(ac.signal)).rejects.toThrow("render aborted");
    await vi.waitFor(() => expect(server.open).toBe(1));
    await wait(100);
    ac.abort();
    await done;
    await vi.waitFor(() => expect(server.open).toBe(0));
    const { requests } = server;
    await wait(200);
    expect(server.requests).toBe(requests);
    expect(logged()).toEqual([]);
  }

  const all = async (frames: AsyncIterable<unknown>) => {
    for await (const _ of frames);
  };

  it.each([
    ["renderStill", (comp, signal) => renderStill(comp, { frame: 5, signal })],
    ["renderFrames", (comp, signal) => all(renderFrames(comp, { signal }))],
    ["renderComposition", (comp, signal) => renderComposition(comp, { output, signal })],
    [
      "renderToStream",
      (comp, signal) => {
        const { stream, done } = renderToStream(comp, { signal });
        stream.on("error", () => {}).resume();
        return done;
      },
    ],
  ] as [
    string,
    (comp: Comp, signal: AbortSignal) => Promise<unknown>,
  ][])("ends the request of %s, and the next render loads the image again", async (_name, render) => {
    const server = await serve();
    server.fail = "silent";
    const comp = makeComp(image(server.url));
    await cancel(server, (signal) => render(comp, signal));
    server.fail = null;
    expect((await renderStill(comp, { frame: 5 })).equals(await withImage())).toBe(true);
    expect(server.requests).toBe(2);
  });

  it("works in the middle of the image too", async () => {
    const server = await serve();
    server.failAfter(128 * 1024, "silent");
    const comp = makeComp(image(server.url));
    await cancel(server, (signal) => renderStill(comp, { frame: 5, signal }));
    server.failAfter(Number.POSITIVE_INFINITY, "silent");
    server.fail = null;
    expect((await renderStill(comp, { frame: 5 })).equals(await withImage())).toBe(true);
  });

  it("can be done twice in a row", async () => {
    const server = await serve();
    server.fail = "silent";
    const comp = makeComp(image(server.url));
    await cancel(server, (signal) => renderStill(comp, { frame: 5, signal }));
    await cancel(server, (signal) => renderStill(comp, { frame: 5, signal }));
    server.fail = null;
    expect((await renderStill(comp, { frame: 5 })).equals(await withImage())).toBe(true);
  });

  it("ends the request of an image that isn't on screen yet, and loads it again", async () => {
    const server = await serve();
    server.fail = "silent";
    const comp = makeComp(image(server.url), 10);
    const ac = new AbortController();
    const frames = renderFrames(comp, { signal: ac.signal });
    await frames.next();
    await vi.waitFor(() => expect(server.open).toBe(1));
    ac.abort();
    await expect(frames.next()).rejects.toThrow("render aborted");
    await vi.waitFor(() => expect(server.open).toBe(0));
    server.fail = null;
    const recovered = await renderStill(comp, { frame: 12 });
    const local = await renderStill(makeComp(image(png), 10), { frame: 12 });
    expect(recovered.equals(local)).toBe(true);
  });

  it("lets the same frame render again at once", async () => {
    const server = await serve();
    for (const ms of [0, 5, 20]) {
      const comp = makeComp(image(server.url));
      const ac = new AbortController();
      const first = renderStill(comp, { frame: 5, signal: ac.signal });
      await wait(ms);
      ac.abort();
      await first.catch(() => {});
      expect((await renderStill(comp, { frame: 5 })).equals(await withImage())).toBe(true);
    }
  });

  it("keeps an image that is loaded already", async () => {
    const server = await serve();
    const comp = makeComp(image(server.url));
    await renderStill(comp, { frame: 5 });
    const signal = AbortSignal.abort();
    await expect(renderStill(comp, { frame: 6, signal })).rejects.toThrow("render aborted");
    await renderStill(comp, { frame: 7 });
    expect(server.requests).toBe(1);
  });
});

describe("overlapping renders of one composition", { timeout: 5000 }, () => {
  /** A server that takes a while, so the renders overlap while the image loads. */
  async function slow() {
    const server = await serve();
    server.pause = 40;
    return { server, comp: makeComp(image(server.url)) };
  }

  it("keeps the image of a still when another still of the same frame is aborted", async () => {
    for (const abortFirst of [true, false]) {
      const { server, comp } = await slow();
      const ac = new AbortController();
      const aborted = () => renderStill(comp, { frame: 5, signal: ac.signal });
      const other = () => renderStill(comp, { frame: 5 });
      const [a, b] = abortFirst ? [aborted(), other()] : [other(), aborted()];
      const [lost, kept] = abortFirst ? [a, b] : [b, a];
      const done = expect(lost).rejects.toThrow("render aborted");
      await vi.waitFor(() => expect(server.open).toBe(1));
      ac.abort();
      await done;
      expect((await kept).equals(await withImage())).toBe(true);
      expect(server.requests).toBe(1);
    }
  });

  it("keeps the image of a still that starts right after an abort in onProgress", async () => {
    const server = await serve();
    server.pause = 40;
    const comp = makeComp(image(server.url), 10);
    const ac = new AbortController();
    let still: Promise<Buffer> | undefined;
    const onProgress = () => {
      if (still) return;
      ac.abort();
      still = renderStill(comp, { frame: 12 });
    };
    await expect(
      renderComposition(comp, { output, signal: ac.signal, onProgress }),
    ).rejects.toThrow("render aborted");
    const local = await renderStill(makeComp(image(png), 10), { frame: 12 });
    expect((await still)?.equals(local)).toBe(true);
  });

  it("keeps the image of a still when old frames that were aborted finish late", async () => {
    const server = await serve();
    server.pause = 40;
    const comp = makeComp(image(server.url), 10);
    const ac = new AbortController();
    const frames = renderFrames(comp, { signal: ac.signal });
    await frames.next();
    ac.abort();
    const still = renderStill(comp, { frame: 12 });
    await expect(frames.next()).rejects.toThrow("render aborted");
    const local = await renderStill(makeComp(image(png), 10), { frame: 12 });
    expect((await still).equals(local)).toBe(true);
  });

  it("ends the requests once the last render that wants them is over", async () => {
    const server = await serve();
    server.fail = "silent";
    const comp = makeComp(image(server.url), 10);
    const ac = new AbortController();
    const frames = renderFrames(comp, { signal: ac.signal });
    const others = renderFrames(comp);
    await frames.next();
    await others.next();
    await vi.waitFor(() => expect(server.open).toBe(1));
    ac.abort();
    await wait(100);
    expect(server.open).toBe(1);
    await others.return(undefined);
    await vi.waitFor(() => expect(server.open).toBe(0));
  });
});

describe("an image without a size, after an abort", { timeout: 5000 }, () => {
  it("is laid out right on the first frame of a scene that starts later", async () => {
    const server = await serve();
    const scene = () => {
      const row = new Flex({
        width: 64,
        height: 48,
        flexDirection: "row",
        alignItems: "flex-start",
      });
      row.add(new Image({ src: server.url }), new Rect({ width: 20, height: 20, fill: "#00ff00" }));
      return makeComp(row, 10);
    };
    /** Frame 10, with the image loaded while the earlier frames were drawn. */
    const firstShown = async (comp: ReturnType<typeof scene>) => {
      for await (const { frame, data } of renderFrames(comp)) {
        if (frame === 0) {
          await vi.waitFor(() => expect([server.requests, server.open]).toEqual([before + 1, 0]));
          await wait(100);
        }
        if (frame === 10) return data;
      }
      throw new Error("frame 10 was never drawn");
    };
    let before = server.requests;
    const expected = await firstShown(scene());

    server.fail = "silent";
    const comp = scene();
    const ac = new AbortController();
    const frames = renderFrames(comp, { signal: ac.signal });
    await frames.next();
    await vi.waitFor(() => expect(server.open).toBe(1));
    ac.abort();
    await expect(frames.next()).rejects.toThrow("render aborted");
    server.fail = null;
    before = server.requests;
    expect((await firstShown(comp)).equals(expected)).toBe(true);
  });
});

describe("loading an image from a server", () => {
  async function listen(server: Server): Promise<number> {
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    onTestFinished(() => {
      server.closeAllConnections();
      server.close();
    });
    return (server.address() as AddressInfo).port;
  }

  it("follows redirects", async () => {
    const target = await serve();
    const server = await serve();
    server.redirect = target.url;
    expect((await loadImageNode(server.url)).naturalWidth).toBe(640);
  });

  it("rejects when the server answers with an error", async () => {
    const server = await serve();
    server.fail = 404;
    await expect(loadImageNode(server.url)).rejects.toThrow(/: the server answered 404$/);
    await vi.waitFor(() => expect(server.open).toBe(0));
  });

  it("rejects when the connection drops in the middle", async () => {
    const server = await serve();
    server.dropEvery = 128 * 1024;
    await expect(loadImageNode(server.url)).rejects.toThrow(`can't read ${server.url}`);
  });

  it("prints only the code of an error answer, not the text the server sent with it", async () => {
    const server = createServer((_req, res) => {
      res.writeHead(403, "\x9b31m token=secret").end();
    });
    const port = await listen(server);
    const url = `http://127.0.0.1:${port}/a.png`;
    await expect(loadImageNode(url)).rejects.toThrow(
      new Error(`[smoove] can't read ${url}: the server answered 403`),
    );
    const media = new MediaInput(url);
    await expect(media.wait(media.input.getPrimaryVideoTrack())).rejects.toThrow(
      new Error(`[smoove] can't read ${url}: the server answered 403`),
    );
    media.dispose();
  });

  function useProxy(address: string): void {
    for (const name of ["https_proxy", "HTTPS_PROXY", "http_proxy", "HTTP_PROXY"]) {
      vi.stubEnv(name, undefined);
    }
    vi.stubEnv("HTTPS_PROXY", address);
    onTestFinished(() => void vi.unstubAllEnvs());
  }

  it.each([
    "abort",
    "timeout",
  ])("closes a proxy connection that never answers on %s", async (how) => {
    const sockets = new Set<Socket>();
    const proxy = createServer().on("connect", (_req, socket) => {
      socket.once("end", () => socket.end()).resume();
    });
    proxy.on("connection", (socket) => {
      sockets.add(socket);
      socket.on("error", () => {}).once("close", () => sockets.delete(socket));
    });
    useProxy(`http://127.0.0.1:${await listen(proxy)}`);
    if (how === "timeout") idleTimeout(200);
    const ac = new AbortController();
    const done = expect(
      loadImageNode("http://127.0.0.1:9/a.png", { signal: ac.signal }),
    ).rejects.toThrow("can't read");
    await vi.waitFor(() => expect(sockets.size).toBe(1));
    if (how === "abort") ac.abort();
    await done;
    await vi.waitFor(() => expect(sockets.size).toBe(0));
  });

  it("goes through the proxy from the environment", async () => {
    const target = await serve();
    const tunnels: unknown[] = [];
    const proxy = createServer();
    proxy.on("connect", (req, socket) => {
      tunnels.push(req.url);
      const { hostname, port } = new URL(target.url);
      const out = connect(Number(port), hostname, () => {
        socket.write("HTTP/1.1 200 OK\r\n\r\n");
        out.pipe(socket).pipe(out);
      });
      out.on("error", () => socket.destroy());
      socket.on("error", () => out.destroy());
    });
    const port = await listen(proxy);
    useProxy(`http://127.0.0.1:${port}`);
    expect((await loadImageNode(target.url)).naturalWidth).toBe(640);
    expect(tunnels).toEqual([new URL(target.url).host]);
  });
});
