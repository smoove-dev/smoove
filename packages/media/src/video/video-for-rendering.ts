import { getMediaTime, type VideoDriver, type VideoDriverContext } from "./driver.js";

/**
 * Deterministic, gated frame production — Remotion's `VideoForRendering`. Never
 * plays in realtime: each tick seeks the source to the exact media time and
 * holds a `delayRender` handle so `Composition.renderFrame()` waits for the
 * decoded frame before the canvas is captured. When the video failed to load, or
 * the seek fails, `renderFrame()` rejects.
 */
export class RenderingVideoDriver implements VideoDriver {
  private _lastMediaTime = Number.NaN;
  /** The seek to `_lastMediaTime`, while it runs. */
  private _running: Promise<void> | null = null;
  /** The render handles that wait for a seek. */
  private readonly _handles = new Set<number>();
  private _disposed = false;

  constructor(private readonly ctx: VideoDriverContext) {}

  tick(localFrame: number): void {
    const { source } = this.ctx;
    const mediaTime = getMediaTime(localFrame, this.ctx.timing);
    if (mediaTime === this._lastMediaTime) {
      // Still on its way: this frame has to wait for it too, and fail with it.
      if (this._running) {
        this._hold(this._running, mediaTime);
        return;
      }
      // Already decoded this exact frame and the source is live — just redraw.
      if (source.isReady) {
        this.ctx.redraw();
        return;
      }
    }
    this._lastMediaTime = mediaTime;

    // Gate the frame: wait for the source to become decodable (the async
    // `load()` fired in the constructor may still be in flight), then seek to
    // the exact media time. Holding the handle across both steps is what keeps
    // `renderFrame()` from capturing a blank frame before the video is ready.
    const running = this._waitReady()
      .then(() => {
        if (!this._disposed) return source.seek(mediaTime);
      })
      .then(() => {
        if (!this._disposed) this.ctx.redraw();
      })
      .catch((err: unknown) => {
        // The source still shows another frame, so a second try has to seek again.
        if (this._running === running) this._lastMediaTime = Number.NaN;
        throw err;
      })
      .finally(() => {
        if (this._running === running) this._running = null;
      });
    this._running = running;
    this._hold(running, mediaTime);
  }

  /** Keep `renderFrame()` waiting for a seek, and fail it when the seek fails. */
  private _hold(seek: Promise<void>, mediaTime: number): void {
    const { comp } = this.ctx;
    const handle = comp._kmDelayFrame(`seek video -> ${mediaTime.toFixed(4)}s`);
    this._handles.add(handle);
    // After a dispose the handle is gone already, and both of these do nothing.
    seek.then(
      () => {
        this._handles.delete(handle);
        comp.continueRender(handle);
      },
      (err: unknown) => {
        this._handles.delete(handle);
        comp._kmFailRender(handle, err);
      },
    );
  }

  /** Resolves when the source can be drawn, and rejects when it failed to load. */
  private _waitReady(): Promise<void> {
    const { source } = this.ctx;
    // Short-circuit when already ready: registering `onReady` here would invoke
    // the callback synchronously (sources fire immediately when ready), and the
    // callback references `off` before its `const` is initialized (TDZ).
    if (source.isReady) return Promise.resolve();
    return new Promise<void>((resolve, reject) => {
      this.ctx.loading.catch(reject);
      const off = source.onReady(() => {
        off();
        resolve();
      });
    });
  }

  deactivate(): void {
    this._lastMediaTime = Number.NaN;
    this._running = null;
  }

  /** A destroyed source may never get ready or end its seeks, so stop waiting for it. */
  dispose(): void {
    this._disposed = true;
    for (const handle of this._handles) this.ctx.comp.continueRender(handle);
    this._handles.clear();
  }
}
