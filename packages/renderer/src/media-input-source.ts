import { ALL_FORMATS, FilePathSource, Input, type Source, UrlSource } from "mediabunny";

/** A read fails after this many failed requests in a row while it waits. */
const MAX_FAILED_REQUESTS = 4;

type Read = { failed: number; fail: (cause: unknown) => void };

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

  constructor(private readonly src: string) {
    this.input = new Input({ formats: ALL_FORMATS, source: this._makeSource() });
  }

  /** Wait for something that reads the file. Rejects when the server stays out of reach. */
  wait<T>(reading: Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const read: Read = {
        failed: 0,
        fail: (cause) => {
          this._reads.delete(read);
          reject(new Error(`[smoove] can't read ${this.src}: ${explain(cause)}`, { cause }));
        },
      };
      this._reads.add(read);
      const held = this._held;
      this._held = [];
      for (const resume of held) resume();
      reading.then(resolve, reject).finally(() => this._reads.delete(read));
    });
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
  private _makeSource(): Source {
    const { src } = this;
    if (/^https?:\/\//i.test(src)) {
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
    const response = await fetch(...args);
    if (!response.ok) {
      // Mediabunny would throw this one itself, also when nothing can catch it.
      await response.body?.cancel();
      throw new HttpError(response);
    }
    this._lastFailed = false;
    return response;
  }

  /** Returns the seconds until the next try. */
  private _onFailedRequest(error: unknown): number {
    this._lastFailed = true;
    const final = error instanceof HttpError && error.final;
    let failed = 0;
    for (const read of this._reads) {
      read.failed++;
      if (final || read.failed >= MAX_FAILED_REQUESTS) read.fail(error);
      else failed = Math.max(failed, read.failed);
    }
    return failed === 0 ? 0 : 2 ** (failed - 2);
  }
}

class HttpError extends Error {
  /** Asking again won't change the answer. */
  readonly final: boolean;

  constructor({ status, statusText }: Response) {
    super(`the server answered ${status} ${statusText}`.trim());
    this.final = status < 500 && status !== 408 && status !== 429;
  }
}

/** `fetch` only says "fetch failed", and keeps the reason in `cause`. */
function explain(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  const { code, message } = (error.cause ?? {}) as { code?: string; message?: string };
  const reason = message || code;
  return reason ? `${error.message} (${reason})` : error.message;
}

function fileUrlToPath(url: string): string {
  try {
    return new URL(url).pathname;
  } catch {
    return url;
  }
}
