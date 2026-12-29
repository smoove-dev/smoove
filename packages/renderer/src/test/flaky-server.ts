import { once } from "node:events";
import { closeSync, openSync, readSync, statSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

type Failure = "drop" | "silent" | number;

export type FlakyServer = {
  url: string;
  /** Requests so far, answered or not. */
  requests: number;
  /** Requests that are still open: no full answer yet, and the client still waits. */
  open: number;
  /** Drop every connection, keep it open but send nothing, or answer with an HTTP status. */
  fail: Failure | null;
  /** Send every request to this address instead. */
  redirect: string | null;
  /** Drop each connection after this many bytes. The next one works again. */
  dropEvery: number;
  /** Wait this many milliseconds before each answer. */
  delay: number;
  /** Answer range requests. When off, every answer starts at byte 0. */
  ranges: boolean;
  /** Milliseconds between two chunks. */
  pause: number;
  /** Fail like this once the server has sent `bytes` in total. */
  failAfter(bytes: number, how: Failure): void;
  close(): Promise<void>;
};

const CHUNK = 64 * 1024;

/** Serves one file with range requests, until told to stop doing so. */
export async function flakyServer(file: string): Promise<FlakyServer> {
  const { size } = statSync(file);
  const fd = openSync(file, "r");
  let sent = 0;
  let limit = Number.POSITIVE_INFINITY;
  let how: Failure = "drop";
  const server: Server = createServer(async (req, res) => {
    state.requests++;
    state.open++;
    res.once("close", () => state.open--);
    res.on("error", () => {});
    if (state.delay > 0) await new Promise((resolve) => setTimeout(resolve, state.delay));
    if (state.fail === "drop") return void req.socket.destroy();
    if (state.fail === "silent") return;
    if (state.fail !== null) return void res.writeHead(state.fail).end();
    if (state.redirect !== null) {
      return void res.writeHead(302, { Location: state.redirect }).end();
    }
    const range = state.ranges ? /(\d+)-/.exec(req.headers.range ?? "") : null;
    const start = Number(range?.[1] ?? 0);
    const headers: Record<string, string | number> = { "Content-Length": size - start };
    if (range) headers["Content-Range"] = `bytes ${start}-${size - 1}/${size}`;
    res.writeHead(range ? 206 : 200, headers);
    for (let at = start; at < size && !res.destroyed; at += CHUNK) {
      if (sent >= limit) state.fail = how;
      if (state.fail === "silent") return;
      if (state.fail !== null || at - start >= state.dropEvery) return void res.destroy();
      const chunk = Buffer.alloc(Math.min(CHUNK, size - at, start + state.dropEvery - at));
      readSync(fd, chunk, 0, chunk.length, at);
      sent += chunk.length;
      // Wait for the client, so it can't buffer the whole file at once.
      await new Promise<void>((resolve) => {
        const next = () => {
          res.off("close", next);
          resolve();
        };
        res.once("close", next);
        res.write(chunk, () => setTimeout(next, state.pause));
      });
    }
    res.end();
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const state: FlakyServer = {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/media`,
    requests: 0,
    open: 0,
    fail: null,
    redirect: null,
    dropEvery: Number.POSITIVE_INFINITY,
    delay: 0,
    ranges: true,
    pause: 1,
    failAfter(bytes, status) {
      limit = sent + bytes;
      how = status;
    },
    async close() {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
      closeSync(fd);
    },
  };
  return state;
}
