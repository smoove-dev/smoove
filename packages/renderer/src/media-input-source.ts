import { ALL_FORMATS, FilePathSource, Input, type Source, UrlSource } from "mediabunny";

/** A read fails after this many requests in a row that failed and brought no data. */
const MAX_FAILED_REQUESTS = 4;

type Read = { failed: number; fail: (error: unknown) => void };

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
 */
export class MediaInput {
  readonly input: Input;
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

  dispose(): void {
    this._held = [];
    this.input.dispose();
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
    if (src.startsWith("file://")) return new FilePathSource(fileUrlToPath(src));
    return new FilePathSource(src);
  }

  private async _fetch(...args: Parameters<typeof fetch>): Promise<Response> {
    if (this._lastFailed && this._reads.size === 0) {
      await new Promise<void>((resume) => this._held.push(resume));
    }
    const url = String(args[0] instanceof Request ? args[0].url : args[0]);
    if (!URL.canParse(url)) throw new FinalError("the URL isn't valid");
    if (hasCredentials(url)) throw new FinalError("the URL has a username or password in it");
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
      const { status, statusText } = response;
      const message = `the server answered ${status} ${statusText}`.trim();
      const temporary = status >= 500 || status === 408 || status === 429;
      throw temporary ? new Error(message) : new FinalError(message);
    }
    this._lastFailed = false;
    return this._watch(response, url);
  }

  /**
   * Start counting from zero again whenever data arrives. The headers alone
   * don't count: a server can answer and then drop the connection every time.
   */
  private _watch(response: Response, url: string): Response {
    if (!response.body) return response;
    let position = 0;
    const onData = (bytes: number): void => {
      position += bytes;
      if (response.status !== 206) {
        if (position <= (this._furthest.get(url) ?? 0)) return;
        this._furthest.set(url, position);
      }
      for (const read of this._reads) read.failed = 0;
    };
    const body = response.body.pipeThrough(
      new TransformStream<Uint8Array, Uint8Array>({
        transform(chunk, controller) {
          onData(chunk.length);
          controller.enqueue(chunk);
        },
      }),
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

/** `fetch` only says "fetch failed", and keeps the reason in `cause`. */
function explain(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  const { code, message } = (error.cause ?? {}) as { code?: string; message?: string };
  const reason = message || code;
  return reason ? `${error.message} (${reason})` : error.message;
}

/** Cut passwords, query strings and fragments out of the URLs in a text. */
function withoutSecrets(text: string): string {
  return text.replace(/https?:\/\/[^\s"'<>]+/gi, withoutQuery);
}

function isUrl(src: string): boolean {
  return /^https?:\/\//i.test(src);
}

function withoutQuery(url: string): string {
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
