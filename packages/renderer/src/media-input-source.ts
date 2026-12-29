import { ALL_FORMATS, Input, type Source, UrlSource } from "mediabunny";
import { localFileSource } from "./local-file-source.js";

/** A read fails after this many requests in a row that failed and brought no data. */
const MAX_FAILED_REQUESTS = 4;

/** The silence of a server is measured in this many steps. */
const IDLE_STEPS = 10;

type Read = { failed: number; fail: (error: unknown) => void; cancel: (reason: Error) => void };

/**
 * A Mediabunny {@link Input} that gives up on a server it can't reach.
 *
 * Mediabunny retries network errors without a limit, and a limit on its own is
 * not safe. It also fetches ahead, and when it gives up on data that no read
 * is waiting for, it throws where nobody can catch it, which ends the process.
 * So requests here never give up. The read that waits for one does, and until
 * the next read, a failed request waits instead of trying again.
 *
 * That only works if every read goes through {@link wait} or {@link each}.
 *
 * A server can also accept a request and then go silent. After {@link idleTimeout}
 * without any data, that request counts as failed.
 */
export class MediaInput {
  /** How many milliseconds a server may stay silent while a request waits for it. */
  static idleTimeout = 30_000;

  readonly input: Input;
  /** The requests that are still running. */
  private readonly _requests = new Set<AbortController>();
  private _disposed = false;
  private readonly _reads = new Set<Read>();
  /** Requests on hold until something reads again. */
  private _held: Array<() => void> = [];
  private _lastFailed = false;
  /** How far each file without range support got: every answer starts it over. */
  private readonly _furthest = new Map<string, number>();
  /** The source for error messages, without passwords or signatures. */
  readonly name: string;

  private readonly _src: string;

  constructor(src: string) {
    this._src = src;
    this.name = isUrl(src) && URL.canParse(src) ? withoutQuery(src) : withoutSecretParts(src);
    this.input = new Input({ formats: ALL_FORMATS, source: this._makeSource(src) });
  }

  /**
   * Wait for something that reads the file. Rejects when the server stays out of
   * reach, or when the file can't be read, with an error that names the file.
   */
  wait<T>(reading: Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const read: Read = {
        failed: 0,
        fail: (error) => {
          this._reads.delete(read);
          reject(this._readError(error));
        },
        cancel: (reason) => {
          this._reads.delete(read);
          reject(reason);
        },
      };
      this._reads.add(read);
      const held = this._held;
      this._held = [];
      for (const resume of held) resume();
      reading.then(resolve, read.fail).finally(() => this._reads.delete(read));
    });
  }

  private _readError(error: unknown): Error {
    const reason = explain(error);
    const safe = withoutSecrets(this._withoutPath(reason, error));
    // A log prints the cause too, so leave out one that repeats a secret.
    const options = safe === reason ? { cause: error } : undefined;
    return new Error(`[smoove] can't read ${this.name}: ${safe}`, options);
  }

  /**
   * The system repeats the path it couldn't open, which can be an address that was
   * taken for one: the source itself, or a segment in a playlist.
   */
  private _withoutPath(reason: string, error: unknown): string {
    // Node prints this one escaped, so it can't be found in the text.
    if (this._src.includes("\0")) return "the path has a null byte in it";
    const { path } = (error ?? {}) as { path?: unknown };
    // A function, because `$&` in a plain replacement stands for the match.
    const text = reason.replaceAll(this._src, () => this.name);
    return typeof path === "string" ? text.replaceAll(path, () => withoutSecretParts(path)) : text;
  }

  /** Iterate samples, with {@link wait} on each. */
  async *each<T extends { close(): void }>(
    samples: AsyncGenerator<T, void, unknown>,
  ): AsyncGenerator<T, void, unknown> {
    let next: Promise<IteratorResult<T, void>> | null = null;
    try {
      while (true) {
        next = samples.next();
        const { done, value } = await this.wait(next);
        next = null;
        if (done) return;
        yield value;
      }
    } finally {
      const closed = samples.return();
      if (next) {
        // This read failed, but it can still finish when the server comes back.
        next.then(({ value }) => value?.close()).catch(() => {});
        closed.catch(() => {});
      } else {
        await closed;
      }
    }
  }

  /**
   * Stop everything that runs now: reads reject with `reason`, and requests end.
   * The next read starts them again.
   */
  cancel(reason: Error): void {
    this._lastFailed = true;
    for (const read of this._reads) read.cancel(reason);
    this._abortRequests();
  }

  dispose(): void {
    this._held = [];
    this._disposed = true;
    this.input.dispose();
    this._abortRequests();
  }

  private _abortRequests(): void {
    for (const request of this._requests) request.abort();
    this._requests.clear();
  }

  /**
   * Server renders feed filesystem paths (and `file://` URLs); remote `http(s)`
   * URLs are fetched. Anything else is treated as a local path.
   */
  private _makeSource(src: string): Source {
    if (isUrl(src)) {
      return new UrlSource(src, {
        fetchFn: (url, init) => this._fetch(url, init),
        getRetryDelay: (_attempts, error) => this._onFailedRequest(error),
      });
    }
    if (src.startsWith("file://")) return localFileSource(fileUrlToPath(src));
    return localFileSource(src);
  }

  /** @internal */
  async _fetch(...args: Parameters<typeof fetch>): Promise<Response> {
    // Nothing reads any more, so don't answer: an error would only make it ask again.
    if (this._disposed) return new Promise<never>(() => {});
    if (this._lastFailed && this._reads.size === 0) {
      await new Promise<void>((resume) => this._held.push(resume));
    }
    const url = String(args[0] instanceof Request ? args[0].url : args[0]);
    if (!URL.canParse(url)) throw new FinalError("the URL isn't valid");
    if (hasCredentials(url)) throw new FinalError("the URL has a username or password in it");
    const request = new AbortController();
    this._requests.add(request);
    const outer = args[1]?.signal;
    const end = () => {
      this._requests.delete(request);
      request.abort();
    };
    if (outer?.aborted) end();
    outer?.addEventListener("abort", end, { once: true });
    try {
      const init = { ...args[1], signal: request.signal };
      const response = await notSilent(this._request(args[0], init), request);
      return this._watch(response, url, request);
    } catch (error) {
      this._requests.delete(request);
      throw error;
    }
  }

  private async _request(...args: Parameters<typeof fetch>): Promise<Response> {
    const response = await fetch(...args).catch((error: unknown) => {
      // Network errors have a code. Without one, `fetch` refused the request itself.
      const cause = error instanceof Error ? error.cause : undefined;
      const code = (cause as { code?: string } | undefined)?.code;
      const refused = cause instanceof Error && (!code || code === "ERR_INVALID_URL");
      // Without the cause: for a redirect to a broken URL, it holds that whole URL.
      throw refused ? new FinalError(explain(error)) : error;
    });
    if (!response.ok) {
      // Mediabunny would throw this one itself, also when nothing can catch it.
      await response.body?.cancel();
      const { status } = response;
      // Without the status text: the server can put anything in it.
      const message = `the server answered ${status}`;
      const temporary = status >= 500 || status === 408 || status === 429;
      throw temporary ? new Error(message) : new FinalError(message);
    }
    this._lastFailed = false;
    return response;
  }

  /**
   * Start counting from zero again whenever data arrives. The headers alone
   * don't count: a server can answer and then drop the connection every time.
   */
  private _watch(response: Response, url: string, request: AbortController): Response {
    if (!response.body) {
      this._requests.delete(request);
      return response;
    }
    let position = 0;
    const onData = (bytes: number): void => {
      position += bytes;
      if (response.status !== 206) {
        if (position <= (this._furthest.get(url) ?? 0)) return;
        this._furthest.set(url, position);
      }
      for (const read of this._reads) read.failed = 0;
    };
    const reader = response.body.getReader();
    const body = new ReadableStream<Uint8Array>(
      {
        // Only runs while something waits for data, so the server isn't blamed for
        // the time in which nothing here reads.
        pull: async (controller) => {
          try {
            const { done, value } = await notSilent(reader.read(), request);
            if (!done) {
              onData(value.length);
              controller.enqueue(value);
              return;
            }
            controller.close();
          } catch (error) {
            controller.error(error);
          }
          this._requests.delete(request);
        },
        cancel: (reason) => {
          this._requests.delete(request);
          return reader.cancel(reason);
        },
      },
      { highWaterMark: 0 },
    );
    // Not a new Response: that one would lose `url` and `redirected`.
    return Object.defineProperty(response, "body", { value: body });
  }

  /** Returns the seconds until the next try. */
  private _onFailedRequest(error: unknown): number {
    this._lastFailed = true;
    const final = error instanceof FinalError;
    let failed = 0;
    for (const read of this._reads) {
      read.failed++;
      if (final || read.failed >= MAX_FAILED_REQUESTS) read.fail(error);
      else failed = Math.max(failed, read.failed);
    }
    return failed === 0 ? 0 : 2 ** (failed - 2);
  }
}

/** Asking again would get the same answer. */
class FinalError extends Error {}

/**
 * Wait for the server. When it stays silent for too long, end the request and reject.
 *
 * It counts steps instead of looking at the clock: while this process is busy, data
 * can arrive without anyone seeing it, and that time counts as one step at most.
 */
export async function notSilent<T>(data: Promise<T>, request: AbortController): Promise<T> {
  const limit = MediaInput.idleTimeout;
  let steps = 0;
  let timer: ReturnType<typeof setInterval> | undefined;
  const silence = new Promise<never>((_, reject) => {
    timer = setInterval(() => {
      if (++steps < IDLE_STEPS) return;
      reject(new Error(`the server sent nothing for ${limit / 1000} seconds`));
      request.abort();
    }, limit / IDLE_STEPS);
  });
  try {
    return await Promise.race([data, silence]);
  } finally {
    clearInterval(timer);
  }
}

/** `fetch` only says "fetch failed", and keeps the reason in `cause`. */
export function explain(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  const { code, message } = (error.cause ?? {}) as { code?: string; message?: string };
  const reason = message || code;
  return reason ? `${error.message} (${reason})` : error.message;
}

/** Cut passwords, query strings and fragments out of the URLs in a text. */
function withoutSecrets(text: string): string {
  return text.replace(/https?:\/\/[^\s"'<>]+/gi, withoutQuery);
}

export function isUrl(src: string): boolean {
  return /^https?:\/\//i.test(src);
}

export function withoutQuery(url: string): string {
  if (!URL.canParse(url)) return "a URL that isn't valid";
  const { origin, pathname } = new URL(url);
  return origin + pathname;
}

/**
 * What {@link withoutQuery} does, for a source that can't be parsed or that isn't
 * for `fetch`, such as `//host/a.mp4` or `rtsp://host/a.mp4`. Leaves the rest as
 * it was written, so a typo stays visible. Local paths and `file://` URLs stay whole.
 */
function withoutSecretParts(src: string): string {
  // The data is the whole file.
  if (/^\s*data:/i.test(src)) return src.length > 40 ? `${src.slice(0, 40)}...` : src;
  // At least two letters: `C://` is a drive.
  const start = /^\s*(?:(?!file:)[a-z][a-z\d+.-]+:)?\/\//i.exec(src)?.[0];
  // It can still hold a URL, as in `blob:https://host/a`.
  if (start === undefined) return withoutSecrets(src);
  const rest = src.slice(start.length);
  const login = rest.lastIndexOf("@") + 1;
  const query = rest.search(/[?#]/);
  const end = query === -1 ? rest.length : query;
  // The `@` can end a password with a `?` in it, or be part of the query.
  if (login > end) return `${start}...`;
  const cut = query === -1 ? "" : `${rest[query]}...`;
  return start + (login ? "..." : "") + rest.slice(login, end) + cut;
}

function hasCredentials(url: string): boolean {
  const { username, password } = new URL(url);
  return username !== "" || password !== "";
}

function fileUrlToPath(url: string): string {
  try {
    return new URL(url).pathname;
  } catch {
    return url;
  }
}
