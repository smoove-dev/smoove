import { FilePathSource, type Source, UrlSource } from "mediabunny";

/**
 * Mediabunny source for a media src string. Browser srcs are URLs; server
 * renders resolve Vite asset URLs to filesystem paths (the `mediaSrc` helper),
 * so anything that isn't `http(s)` is treated as a local path — mirrors the
 * renderer's `MediaInput`.
 *
 * Aborting `signal` hangs up on the server. Disposing the `Input` alone doesn't:
 * that waits for the server's next bytes, which may never come.
 */
export function makeInputSource(src: string, signal?: AbortSignal): Source {
  if (/^https?:\/\//i.test(src)) return urlSource(src, signal);
  if (src.startsWith("file://")) return new FilePathSource(new URL(src).pathname);
  // Root-relative/relative srcs: in a browser they're asset URLs (Vite serves
  // them; fetch resolves against the page), in Node they're local paths.
  if (typeof document !== "undefined") return urlSource(src, signal);
  return new FilePathSource(src);
}

function urlSource(src: string, signal?: AbortSignal): UrlSource {
  if (!signal) return new UrlSource(src);
  const fetchFn: typeof fetch = (url, init) =>
    // Mediabunny brings its own signal, to end requests it has no more use for.
    fetch(url, {
      ...init,
      signal: AbortSignal.any(init?.signal ? [signal, init.signal] : [signal]),
    });
  return new UrlSource(src, { fetchFn });
}
