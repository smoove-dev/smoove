import type { Composition } from "@smoove/core";
import type { ShowcaseModule, ShowcasePlayer, SwapState } from "./types";

/**
 * Shorter than the 15 seconds the compositions wait for a file: `whenReady()` also
 * resolves when it gives up, and by then we have to know that it did.
 */
const TIMEOUT_MS = 10_000;

/** A composition that is on its way to the player. */
type Rebuild = {
  /** The props that changed. */
  keys: string[];
  /** Resolves when nobody wants it any more. */
  dropped: Promise<void>;
  drop(): void;
};

function startRebuild(keys: string[]): Rebuild {
  let drop = () => {};
  const dropped = new Promise<void>((resolve) => {
    drop = resolve;
  });
  return { keys, dropped, drop };
}

/**
 * Takes changes to a video's props and shows them in the player. Most go straight
 * to the composition on screen. A new photo, clip or shape needs a new composition:
 * it is built and loaded out of sight, then swapped in where the old one was.
 */
export class ShowcaseController<P extends Record<string, unknown>> {
  private readonly player: ShowcasePlayer;
  private readonly module: ShowcaseModule<P>;
  private readonly onState: (state: SwapState) => void;
  private readonly onSwapped: (props: P) => void;
  private readonly timeoutMs: number;

  private latest: P;
  /** What the composition on screen has. */
  private applied: P;
  private current: Composition<P> | null = null;
  private pending: Rebuild | null = null;

  constructor(options: {
    player: ShowcasePlayer;
    module: ShowcaseModule<P>;
    initial: P;
    onState?: (state: SwapState) => void;
    /** Runs after the old composition is destroyed. */
    onSwapped?: (props: P) => void;
    timeoutMs?: number;
  }) {
    this.player = options.player;
    this.module = options.module;
    this.latest = options.initial;
    this.applied = options.initial;
    this.onState = options.onState ?? (() => {});
    this.onSwapped = options.onSwapped ?? (() => {});
    this.timeoutMs = options.timeoutMs ?? TIMEOUT_MS;
  }

  /** The latest values, also while they still load and when they failed to. */
  get props(): P {
    return this.latest;
  }

  start(): void {
    this.current = this.module.create(this.latest);
    this.assign(this.current);
  }

  /** Resolves once the change is on screen, was replaced by a newer one, or failed. */
  async update(patch: Partial<P>): Promise<void> {
    this.latest = { ...this.latest, ...patch };
    const { rebuildOn } = this.module;
    if (!rebuildOn.some((key) => key in patch)) {
      this.applied = { ...this.applied, ...patch };
      this.player.setProps(this.applied);
      return;
    }

    // A newer rebuild replaces the one that still loads.
    this.dropPending();
    const keys = rebuildOn.filter((key) => this.latest[key] !== this.applied[key]);
    if (keys.length > 0) {
      await this.rebuild(keys);
      return;
    }
    // Back to what is on screen, so there is nothing to load.
    this.applied = this.latest;
    this.player.setProps(this.applied);
    this.onState({ rebuilding: [], failed: [] });
  }

  dispose(): void {
    this.dropPending();
    this.player.composition = null;
    this.current?.destroy();
    this.current = null;
  }

  private dropPending(): void {
    this.pending?.drop();
    this.pending = null;
  }

  private async rebuild(keys: string[]): Promise<void> {
    const rebuild = startRebuild(keys);
    this.pending = rebuild;
    this.onState({ rebuilding: keys, failed: [] });

    let next: Composition<P> | null = null;
    let loaded = false;
    try {
      next = this.module.create(this.latest);
      loaded = await this.load(next, rebuild);
    } catch (error) {
      console.error("[showcase] the new video could not be built:", error);
    }

    if (this.pending !== rebuild) {
      next?.destroy();
      return;
    }
    this.pending = null;
    if (!next || !loaded) {
      next?.destroy();
      this.onState({ rebuilding: [], failed: keys });
      return;
    }
    this.swap(next);
    this.onState({ rebuilding: [], failed: [] });
  }

  /** False when it took too long, or when nobody waits for it any more. */
  private async load(next: Composition<P>, rebuild: Rebuild): Promise<boolean> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tooLate = new Promise<false>((resolve) => {
      timer = setTimeout(() => resolve(false), this.timeoutMs);
    });
    const drawn = next
      .whenReady()
      .then(() => next.renderFrame(this.player.getCurrentFrame()))
      .then(() => true);
    // It can still fail after we stopped waiting.
    drawn.catch(() => {});
    try {
      return await Promise.race([drawn, tooLate, rebuild.dropped.then(() => false)]);
    } finally {
      clearTimeout(timer);
    }
  }

  private swap(next: Composition<P>): void {
    const { player } = this;
    // Edits made while it loaded.
    next.setProps(this.latest);
    this.applied = this.latest;

    const frame = Math.min(player.getCurrentFrame(), next.durationInFrames.get() - 1);
    const plays = player.isPlaying() || player.state.playPending.get();
    const volume = player.getVolume();
    const muted = player.isMuted();
    const rate = player.getPlaybackRate();

    // The player starts a new composition here, so frame 0 never shows.
    player.setAttribute("initialframe", String(frame));
    this.assign(next);
    player.setVolume(volume);
    player.setMuted(muted);
    player.setPlaybackRate(rate);
    if (plays) player.play();

    this.current?.destroy();
    this.current = next;
    this.onSwapped(this.applied);
  }

  private assign(comp: Composition<P>): void {
    this.player.composition = comp as unknown as Composition;
    // The player only schedules a draw. Inside an animation frame that is one frame
    // too late, and the viewer sees an empty one.
    comp.draw();
  }
}
