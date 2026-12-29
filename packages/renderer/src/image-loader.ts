import type { IncomingMessage } from "node:http";
import type { ImageLoadOptions, LoadedImage } from "@smoove/core";
import followRedirects from "follow-redirects";
import { HttpsProxyAgent } from "https-proxy-agent";
import { loadImage } from "skia-canvas";
import { explain, isUrl, notSilent, withoutQuery } from "./media-input-source.js";

/**
 * Server image loader backed by skia-canvas. Returns a drawable usable by the
 * konva skia backend. skia-canvas `Image` exposes `width`/`height` but not
 * `naturalWidth`/`naturalHeight`, which `@smoove/core`'s `Image` layout
 * reads — so we define them from the decoded dimensions.
 *
 * Gives up on a server that sends nothing for 30 seconds, as videos and sounds do.
 *
 * Ignores the loader's `crossOrigin` option: CORS is a browser rule, and nothing
 * here taints a canvas.
 */
export async function loadImageNode(
  src: string,
  options?: Pick<ImageLoadOptions, "signal">,
): Promise<LoadedImage> {
  const img = await loadImage(isUrl(src) ? await download(src, options?.signal) : src);
  Object.defineProperty(img, "naturalWidth", {
    get: () => img.width,
    configurable: true,
  });
  Object.defineProperty(img, "naturalHeight", {
    get: () => img.height,
    configurable: true,
  });
  return img as unknown as LoadedImage;
}

/**
 * skia-canvas can download too, but it doesn't show when data arrives. This sends
 * the same request, with the same libraries, so redirects and proxies work alike.
 */
async function download(url: string, signal?: AbortSignal): Promise<Buffer> {
  const request = new AbortController();
  const end = () => request.abort();
  if (signal?.aborted) end();
  signal?.addEventListener("abort", end, { once: true });
  try {
    const response = await notSilent(get(url, request.signal), request);
    const { statusCode = 0 } = response;
    if (statusCode < 200 || statusCode >= 300) {
      // Without the status text: the server can put anything in it.
      throw new Error(`the server answered ${statusCode}`);
    }
    const body: AsyncIterator<Buffer> = response[Symbol.asyncIterator]();
    const chunks: Buffer[] = [];
    while (true) {
      const { done, value } = await notSilent(body.next(), request);
      if (done) return Buffer.concat(chunks);
      chunks.push(value);
    }
  } catch (error) {
    end();
    // Without the cause, which can hold the whole URL with its secrets.
    throw new Error(`[smoove] can't read ${withoutQuery(url)}: ${explain(error)}`);
  } finally {
    signal?.removeEventListener("abort", end);
  }
}

function get(url: string, signal: AbortSignal): Promise<IncomingMessage> {
  const { env } = process;
  const proxy = env.https_proxy || env.HTTPS_PROXY || env.http_proxy || env.HTTP_PROXY;
  return new Promise((resolve, reject) => {
    const { http, https } = followRedirects;
    const { request } = /^https:/i.test(url) ? https : http;
    request(
      url,
      {
        signal,
        headers: { "User-Agent": "Skia Canvas" },
        // The agent needs the signal too: until the proxy answers, the request
        // doesn't have the connection yet, and can't close it.
        agent: proxy ? new HttpsProxyAgent(proxy, { signal }) : undefined,
      },
      resolve,
    )
      .on("error", reject)
      .end();
  });
}
