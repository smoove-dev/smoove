import type { Environment, VideoSource, VideoSourceFactory } from "@smoove/core";
import type { InputVideoTrack, VideoSample } from "mediabunny";
import { Canvas, ImageData, type CanvasRenderingContext2D as SkiaContext } from "skia-canvas";
import { MediaInput } from "./media-input-source.js";
import { loadServerMedia } from "./media-server.js";
import { type StoppableSamples, stoppableSamples } from "./stoppable-samples.js";

type SeekMode = "precise" | "fast";

/** Reuse the current frame within a quarter of a 60fps tick before seeking. */
const SAME_FRAME_EPS = 1 / 240;
/** Forward jumps larger than this restart the decode iterator instead of decoding through. */
const BIGGEST_FORWARD_JUMP = 3;

// Optional decode-resolution cap (0 = uncapped). Mediabunny decode is memory-
// bounded (one reused canvas, reset each frame), so this is now purely a
// throughput/size knob for large background clips, not a leak workaround.
let DECODE_MAX_W = 0;
let DECODE_MAX_H = 0;

/** Cap the decode/blit resolution of node video sources (0,0 = uncapped). */
export function setVideoDecodeCap(maxWidth: number, maxHeight: number): void {
  DECODE_MAX_W = Math.max(0, Math.floor(maxWidth));
  DECODE_MAX_H = Math.max(0, Math.floor(maxHeight));
}

/**
 * Server-side {@link VideoSource} backed by Mediabunny + node-av (FFmpeg C API).
 * The Node analogue of core's browser `MediabunnyVideoSource`: a forward-only
 * {@link VideoSampleSink} iterator decodes frames for the exact timestamp the
 * frame clock asks for; each decoded {@link VideoSample} is copied (RGBA) onto a
 * reused skia `Canvas` that serves as the drawable {@link element} for
 * `Konva.Image`. Replaces the old `FfmpegVideoSource` (one ffmpeg child process
 * per clip, raw-RGBA pipe, manual frame reassembly).
 */
export class MediabunnyVideoSource implements VideoSource {
  private _canvas: Canvas | null = null;
  private _ctx: SkiaContext | null = null;
  private _scratch: Canvas | null = null;
  private _scratchCtx: SkiaContext | null = null;
  private _imageData: ImageData | null = null;

  private _media: MediaInput | null = null;

  private _track: InputVideoTrack | null = null;

  private _ready = false;
  private _disposed = false;
  private readonly _readyCbs = new Set<() => void>();
  private readonly _frameCbs = new Set<() => void>();

  private _w = 0; // blit (display) size
  private _h = 0;
  private _codedW = 0;
  private _codedH = 0;
  private _duration = 0;
  private _firstTs = 0;

  private _iter: AsyncGenerator<VideoSample, void, unknown> | null = null;
  /** Decodes for {@link _iter}. */
  private _decoding: StoppableSamples | null = null;
  private _next: VideoSample | null = null;
  private _curTs = Number.NEGATIVE_INFINITY;

  private _seeking = false;
  /** The last load and the last run of seeks, for {@link cancel} to wait for. */
  private _loading: Promise<void> = Promise.resolve();
  private _draining: Promise<void> = Promise.resolve();
  /** Why the running load or seek has to stop. */
  private _canceled: Error | null = null;
  private _pending: {
    time: number;
    waiting: Array<{ resolve: () => void; reject: (err: unknown) => void }>;
  } | null = null;

  load(src: string): Promise<void> {
    this._loading = this._load(src);
    return this._loading;
  }

  private async _load(src: string): Promise<void> {
    await loadServerMedia();
    if (this._disposed) return;
    if (this._canceled) throw this._canceled;
    const media = new MediaInput(src);
    this._media = media;
    try {
      await this._open(media);
    } catch (err) {
      this._dropIterator();
      media.dispose();
      throw err;
    }
  }

  private async _open(media: MediaInput): Promise<void> {
    const track = await media.wait(media.input.getPrimaryVideoTrack());
    if (!track) throw new Error(`[smoove] no video track in: ${media.name}`);
    if (!(await media.wait(track.canDecode()))) {
      throw new Error(`[smoove] cannot decode video track in: ${media.name}`);
    }
    if (this._disposed) return;

    const dw = await media.wait(track.getDisplayWidth());
    const dh = await media.wait(track.getDisplayHeight());
    let w = dw;
    let h = dh;
    if (DECODE_MAX_W > 0 && DECODE_MAX_H > 0 && (dw > DECODE_MAX_W || dh > DECODE_MAX_H)) {
      const scale = Math.min(DECODE_MAX_W / dw, DECODE_MAX_H / dh);
      w = Math.max(2, Math.round((dw * scale) / 2) * 2);
      h = Math.max(2, Math.round((dh * scale) / 2) * 2);
    }
    this._w = w;
    this._h = h;
    this._duration = await media.wait(track.computeDuration());
    this._firstTs = await media.wait(track.getFirstTimestamp());

    this._canvas = new Canvas(w, h);
    this._ctx = this._canvas.getContext("2d");
    this._track = track;

    await this._satisfy(this._firstTs);
    if (this._disposed) return;

    this._ready = true;
    for (const cb of this._readyCbs) cb();
  }

  get element(): CanvasImageSource | null {
    return this._ready ? (this._canvas as unknown as CanvasImageSource) : null;
  }

  get naturalWidth(): number {
    return this._w;
  }

  get naturalHeight(): number {
    return this._h;
  }

  get duration(): number {
    return this._duration;
  }

  get currentTime(): number {
    return this._curTs === Number.NEGATIVE_INFINITY ? 0 : this._curTs;
  }

  get isReady(): boolean {
    return this._ready;
  }

  seek(timeSeconds: number, _mode: SeekMode = "precise"): Promise<void> {
    const clamped = Math.max(
      this._firstTs,
      this._duration > 0 ? Math.min(this._duration, timeSeconds) : timeSeconds,
    );
    if (!this._seeking && Math.abs(this._curTs - clamped) <= SAME_FRAME_EPS) {
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      if (this._pending) {
        this._pending.time = clamped;
        this._pending.waiting.push({ resolve, reject });
      } else {
        this._pending = { time: clamped, waiting: [{ resolve, reject }] };
      }
      if (!this._seeking) this._draining = this._drainSeek();
    });
  }

  private async _drainSeek(): Promise<void> {
    if (this._seeking || !this._pending) return;
    this._seeking = true;
    while (this._pending) {
      const { time, waiting } = this._pending;
      this._pending = null;
      this._canceled = null;
      try {
        await this._satisfy(time);
        for (const { resolve } of waiting) resolve();
      } catch (err) {
        // Start over on the next seek, so it can't pass with the frame left here.
        void this._iter?.return();
        this._dropIterator();
        for (const { resolve, reject } of waiting) this._disposed ? resolve() : reject(err);
      }
    }
    this._seeking = false;
  }

  /**
   * Make the running load and seeks reject with `reason`, and end their requests.
   * A later seek works again. After a canceled load, the source needs a new `load()`.
   * Resolves once they have stopped.
   */
  async cancel(reason: Error): Promise<void> {
    this._canceled = reason;
    const waiting = this._pending?.waiting ?? [];
    this._pending = null;
    for (const { reject } of waiting) reject(reason);
    this._media?.cancel(reason);
    await Promise.allSettled([this._loading, this._draining]);
  }

  /** Land the owned canvas on the last frame whose start timestamp is <= `t`. */
  private async _satisfy(t: number): Promise<void> {
    if (!this._track) return;
    if (t < this._curTs - SAME_FRAME_EPS || t > this._curTs + BIGGEST_FORWARD_JUMP || !this._iter) {
      await this._restartIterator(t);
    }
    while (true) {
      if (!this._next) this._next = await this._pull();
      if (this._next && this._next.timestamp <= t + SAME_FRAME_EPS) {
        await this._draw(this._next);
        this._next = null;
      } else {
        break;
      }
    }
  }

  private async _restartIterator(t: number): Promise<void> {
    await this._iter?.return();
    this._dropIterator();
    if (this._track && this._media) {
      this._decoding = stoppableSamples(this._track, Math.max(0, t));
      this._iter = this._media.each(this._decoding.samples);
    }
    const first = await this._pull();
    if (first) await this._draw(first);
  }

  private _dropIterator(): void {
    this._iter = null;
    this._decoding?.stop();
    this._decoding = null;
    this._next?.close();
    this._next = null;
    this._curTs = Number.NEGATIVE_INFINITY;
  }

  private async _pull(): Promise<VideoSample | null> {
    if (this._canceled) throw this._canceled;
    if (!this._iter) return null;
    const r = await this._iter.next();
    return r.done ? null : r.value;
  }

  /** Copy a decoded frame (RGBA) onto the owned canvas and notify listeners. */
  private async _draw(sample: VideoSample): Promise<void> {
    this._curTs = sample.timestamp;
    const cw = sample.codedWidth;
    const ch = sample.codedHeight;
    if (!this._imageData || this._codedW !== cw || this._codedH !== ch) {
      this._codedW = cw;
      this._codedH = ch;
      this._scratch = new Canvas(cw, ch);
      this._scratchCtx = this._scratch.getContext("2d");
      this._imageData = new ImageData(cw, ch);
    }
    await sample.copyTo(this._imageData.data, { format: "RGBA" });
    sample.close();

    const sctx = this._scratchCtx;
    const ctx = this._ctx;
    if (!sctx || !ctx) return;
    // reset(), not clearRect: skia-canvas records every draw and clearRect only
    // appends to the recording, so each canvas would keep every decoded frame
    // (8 MB apiece at 1080p) for the life of the source.
    sctx.reset();
    sctx.putImageData(this._imageData, 0, 0);
    ctx.reset();
    if (this._scratch) ctx.drawImage(this._scratch, 0, 0, this._w, this._h);
    for (const cb of this._frameCbs) cb();
  }

  // Pull-based: nothing self-plays. The frame clock drives `seek()` each tick.
  play(): Promise<void> {
    return Promise.resolve();
  }
  pause(): void {}
  setMuted(_muted: boolean): void {}
  setVolume(_volume: number): void {}
  setPlaybackRate(_rate: number): void {}

  onReady(cb: () => void): () => void {
    if (this._ready) {
      cb();
      return () => {};
    }
    this._readyCbs.add(cb);
    return () => this._readyCbs.delete(cb);
  }

  onFrame(cb: () => void): () => void {
    this._frameCbs.add(cb);
    return () => this._frameCbs.delete(cb);
  }

  destroy(): void {
    this._disposed = true;
    void this._iter?.return();
    this._dropIterator();
    this._media?.dispose();
    this._media = null;

    this._track = null;
    this._canvas = null;
    this._ctx = null;
    this._scratch = null;
    this._scratchCtx = null;
    this._imageData = null;
    this._readyCbs.clear();
    this._frameCbs.clear();
    this._pending = null;
  }
}

export const nodeVideoSourceFactory: VideoSourceFactory = (_env: Environment) =>
  new MediabunnyVideoSource();
