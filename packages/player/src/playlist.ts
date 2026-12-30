import type { Composition } from "@smoove/core";
import { absoluteUrl, importComposition, isComposition, resolveComposition } from "./resolve.js";

/**
 * One entry of a playlist: a function that builds a composition (sync or
 * async), the URL of a module like `src`, or a composition that already exists.
 *
 * The player destroys what a function returns once it is done with it, and calls
 * the function again when it needs it, so it must build a new one every time.
 */
export type PlaylistSource = Composition | string | (() => unknown);

/** What a {@link Playlist} needs from the player. `Box` is where a composition is drawn. */
export interface PlaylistHost<Box> {
  readonly loop: boolean;
  /** How many compositions to prepare after the current one. */
  readonly prepareAhead: number;
  /** The frame for the first composition of a new list. */
  readonly initialFrame: number;
  /** Run something when the browser has time. Returns a function that cancels it. */
  whenIdle(run: () => void): () => void;
  /** Put a composition in a hidden box of its own, at this frame. */
  mount(comp: Composition, frame: number): Box;
  /** Draw the current frame right now, not in the next animation frame. */
  draw(comp: Composition, box: Box): void;
  /** Bring one that was just on screen back to its first frame. */
  rewind(comp: Composition, box: Box): void;
  /** Stop a composition and take it out of its box. */
  unmount(comp: Composition, box: Box): void;
  /** Put a prepared composition on screen, in place of the current one. */
  show(comp: Composition, box: Box, index: number, previousIndex: number): void;
  /** Start the current composition again. Also ends a {@link hold}. */
  restart(): void;
  /** Keep the current picture: the next composition isn't ready. May repeat. */
  hold(): void;
  /** The switch that {@link hold} waited for won't happen. Play on, or stay paused. */
  release(playOn: boolean): void;
  failed(error: unknown, index: number): void;
  /** There is nothing left to move on to. */
  finished(): void;
}

/** A composition that is being prepared, is ready, or is on screen. */
interface Load<Box> {
  comp: Composition | null;
  box: Box | null;
  /** The player built it, so it also destroys it. */
  owned: boolean;
  ready: boolean;
  /** Nobody wants it any more. Whatever still runs has to clean up after itself. */
  dropped: boolean;
}

interface Entry<Box> {
  source: PlaylistSource;
  /** What a new list is compared by. */
  key: unknown;
  /** A composition we may not destroy, so we reuse it. */
  kept: Composition | null;
  load: Load<Box> | null;
  failed: boolean;
}

/** Compositions a player destroyed, to explain a function that returns one again. */
const destroyed = new WeakSet<Composition>();

function keyOf(source: PlaylistSource): unknown {
  if (typeof source !== "string") return source;
  try {
    return absoluteUrl(source);
  } catch {
    // Loading it reports what is wrong with it.
    return source;
  }
}

/** Only what a function returns directly is ours: a module is shared with the whole page. */
async function resolveSource(
  source: PlaylistSource,
): Promise<{ comp: Composition; owned: boolean }> {
  if (typeof source === "string") return { comp: await importComposition(source), owned: false };
  if (typeof source === "function") {
    const value = await source();
    if (isComposition(value)) return { comp: value, owned: true };
    return { comp: await resolveComposition(value, NOT_A_COMPOSITION), owned: false };
  }
  return { comp: await resolveComposition(source, NOT_A_COMPOSITION), owned: false };
}
const NOT_A_COMPOSITION =
  "a playlist entry did not resolve to a Composition — expected a function that returns one, the URL of a module, or a Composition";

/**
 * Decides which composition of a list is on screen, which ones are prepared, and
 * when each is released. It has no DOM and no clock: the player does what
 * {@link PlaylistHost} asks for.
 */
export class Playlist<Box> {
  private _entries: Entry<Box>[] = [];
  /** On screen. Not in the list any more when a new list left it out. */
  private _current: Entry<Box> | null = null;
  /** What we are switching to, while it isn't ready. */
  private _target: Entry<Box> | null = null;
  /** The switch wasn't asked for, so one that fails is skipped. */
  private _automatic = false;
  private _started = false;
  /** The place to go on from after {@link releaseAll}. */
  private _place = 0;
  /** No composition of this list was on screen yet. */
  private _fresh = true;
  /** The player keeps the current picture for a switch. */
  private _holding = false;
  private _cancelIdle: (() => void) | null = null;

  constructor(private readonly host: PlaylistHost<Box>) {}

  /** The place of the composition on screen, or -1. */
  get index(): number {
    return this._current ? this._entries.indexOf(this._current) : -1;
  }

  get count(): number {
    return this._entries.length;
  }

  get sources(): readonly PlaylistSource[] {
    return Object.freeze(this._entries.map((entry) => entry.source));
  }

  /** Whether {@link advance} has another composition to go to. */
  get canAdvance(): boolean {
    if (this.host.loop) return this._entries.some((e) => e !== this._current && !e.failed);
    return this._entries.slice(this.index + 1).some((entry) => !entry.failed);
  }

  /** Replace the list. A composition that stays in it is left alone. */
  set(sources: readonly PlaylistSource[]): void {
    const old = this._entries;
    const resumed = this._started ? undefined : old[this._place];
    const keys = sources.map(keyOf);
    const reused = new Set<Entry<Box>>();
    const next: (Entry<Box> | undefined)[] = keys.map((key, i) => {
      const same = old[i];
      if (!same || same.key !== key) return undefined;
      reused.add(same);
      return same;
    });
    this._entries = sources.map((source, i) => {
      const key = keys[i];
      const entry = next[i] ?? old.find((other) => other.key === key && !reused.has(other));
      if (!entry) return { source, key, kept: null, load: null, failed: false };
      reused.add(entry);
      return entry;
    });
    const known = this._current ?? resumed;
    if (!known || !this._entries.includes(known)) this._fresh = true;
    if (resumed) this._place = Math.max(0, this._entries.indexOf(resumed));
    for (const entry of old) {
      if (entry !== this._current && !this._entries.includes(entry)) this._drop(entry);
    }
    if (!this._started) return;

    if (this._target && !this._entries.includes(this._target)) {
      this._target = null;
      if (this.index >= 0) {
        if (!this._automatic) this._release(true);
        else if (!this.advance()) return;
      }
    }
    if (this.index < 0 && !this._target && this._entries[0]) this._switchTo(this._entries[0], true);
    this.update();
  }

  /** The player is on the page: go to where the list was, or to the start. */
  start(): void {
    this._started = true;
    const entry = this._entries[Math.min(this._place, this.count - 1)];
    if (entry && this.index < 0 && !this._target) this._switchTo(entry, true);
    else this.update();
  }

  /** The player left the page. Keep only the current composition, until {@link start}. */
  stop(): void {
    this._releaseLoads(this._current?.load);
    this._started = false;
  }

  goTo(index: number): void {
    const entry = this._entries[index];
    if (!entry) {
      console.warn(`[smoove] goTo(${index}): the playlist has ${this.count} compositions`);
      return;
    }
    if (!this._started) {
      this._place = index;
      return;
    }
    entry.failed = false;
    if (entry !== this._current) {
      this._switchTo(entry, false);
      return;
    }
    if (this._target) {
      this._target = null;
      this._holding = false;
    }
    this.host.restart();
    this.update();
  }

  /** Move by `delta` places, counted from the switch that still waits, if any. */
  step(delta: number): void {
    const place = this._placeAfter(delta);
    if (place !== null) this.goTo(place);
  }

  /** The current composition ended. Returns whether something else follows. */
  advance(): boolean {
    return this._advanceFrom(this.index);
  }

  /** Prepare and release what the current settings ask for. */
  update(): void {
    if (!this._started) return;
    const wanted = this._wanted();
    for (const entry of this._entries) if (!wanted.has(entry)) this._drop(entry);
    this._cancelIdle?.();
    this._cancelIdle = null;
    if (this._target) {
      if (!this._target.load) void this._prepare(this._target);
      return;
    }
    // One at a time, in order.
    for (const entry of wanted) {
      if (entry.load && !entry.load.ready) return;
      if (entry.load || entry.failed) continue;
      this._cancelIdle = this.host.whenIdle(() => {
        this._cancelIdle = null;
        void this._prepare(entry);
      });
      return;
    }
  }

  /** End the list. The composition on screen stays, and is no longer ours to manage. */
  close(): { comp: Composition; owned: boolean } | null {
    const shown = this._current?.load;
    this._current = null;
    this._releaseLoads(shown);
    this._entries = [];
    this._place = 0;
    this._fresh = true;
    return shown?.comp ? { comp: shown.comp, owned: shown.owned } : null;
  }

  /** Let go of every composition, and remember the place for {@link start}. */
  releaseAll(): void {
    this._place = Math.max(0, this.index);
    if (this._current) this._drop(this._current);
    this._current = null;
    this._releaseLoads();
    this._started = false;
  }

  private _releaseLoads(except?: Load<Box> | null): void {
    this._cancelIdle?.();
    this._cancelIdle = null;
    this._target = null;
    this._holding = false;
    for (const entry of this._entries) if (entry.load !== except) this._drop(entry, except);
  }

  private _placeAfter(delta: number): number | null {
    const from = this._target ?? this._current;
    const place = (from ? this._entries.indexOf(from) : -1) + delta;
    if (place >= 0 && place < this.count) return place;
    if (!this.host.loop || this.count < 2) return null;
    return ((place % this.count) + this.count) % this.count;
  }

  /** The entries to have ready: the current one, the target, and those that follow. */
  private _wanted(): Set<Entry<Box>> {
    const wanted = new Set<Entry<Box>>();
    if (this._current && this.index >= 0) wanted.add(this._current);
    if (this._target) wanted.add(this._target);
    let place = this._entries.indexOf((this._target ?? this._current) as Entry<Box>);
    for (let left = this.host.prepareAhead, seen = 1; left > 0 && seen < this.count; seen++) {
      place++;
      if (place >= this.count) {
        if (!this.host.loop) break;
        place = 0;
      }
      const entry = this._entries[place] as Entry<Box>;
      if (entry.failed) continue;
      wanted.add(entry);
      left--;
    }
    return wanted;
  }

  private _advanceFrom(index: number): boolean {
    for (let i = 1; i <= this.count; i++) {
      let place = index + i;
      if (place >= this.count) {
        if (!this.host.loop) break;
        place %= this.count;
      }
      const entry = this._entries[place] as Entry<Box>;
      if (entry === this._current) {
        this._holding = false;
        this.host.restart();
        this.update();
        return true;
      }
      if (entry.failed) continue;
      this._switchTo(entry, true);
      return true;
    }
    this._holding = false;
    this.host.finished();
    this.update();
    return false;
  }

  private _release(playOn: boolean): void {
    if (!this._holding) return;
    this._holding = false;
    this.host.release(playOn);
  }

  private _switchTo(entry: Entry<Box>, automatic: boolean): void {
    this._target = entry;
    this._automatic = automatic;
    if (entry.load?.ready) {
      this._showTarget();
      return;
    }
    this._holding = true;
    this.host.hold();
    this.update();
  }

  private _showTarget(): void {
    const from = this._current;
    const entry = this._target as Entry<Box>;
    const { comp, box } = entry.load as Load<Box> & { comp: Composition; box: Box };
    const previousIndex = this.index;
    this._current = entry;
    this._target = null;
    this._fresh = false;
    this._holding = false;
    this.host.show(comp, box, this.index, previousIndex);
    // A listener may have moved on already.
    if (from && from !== this._current && from !== this._target) this._leave(from);
    this.update();
  }

  /** Release what was on screen, or get it ready to be shown again. */
  private _leave(entry: Entry<Box>): void {
    const load = entry.load;
    if (!this._wanted().has(entry)) this._drop(entry);
    if (!load?.comp || load.box === null || load.comp === this._current?.load?.comp) return;
    // Still prepared, for this entry or for another one with the same composition.
    if (this._entries.some((other) => other.load?.comp === load.comp)) {
      this.host.rewind(load.comp, load.box);
    }
  }

  private async _prepare(entry: Entry<Box>): Promise<void> {
    const load: Load<Box> = { comp: null, box: null, owned: false, ready: false, dropped: false };
    entry.load = load;
    try {
      const { comp, owned } = entry.kept
        ? { comp: entry.kept, owned: false }
        : await resolveSource(entry.source);
      if (!owned) entry.kept = comp;
      if (destroyed.has(comp)) {
        throw new Error(
          "[smoove] a function in the playlist returned a composition that was already destroyed. It must build a new composition every time",
        );
      }
      load.comp = comp;
      load.owned = owned;
      const twin = this._twin(entry);
      if (load.dropped) {
        if (owned && !twin) this._destroy(comp);
        return;
      }
      if (twin) load.box = twin.box;
      else load.box = this.host.mount(comp, this._fresh ? this.host.initialFrame : 0);
      await comp.whenReady();
      if (load.dropped) return;
      if (!twin) this.host.draw(comp, load.box as Box);
      load.ready = true;
    } catch (error) {
      if (!load.dropped) this._fail(entry, error);
      return;
    }
    if (entry === this._target) this._showTarget();
    else this.update();
  }

  private _fail(entry: Entry<Box>, error: unknown): void {
    this._drop(entry);
    entry.failed = true;
    const wasTarget = entry === this._target;
    const place = this._entries.indexOf(entry);
    if (wasTarget) this._target = null;
    this.host.failed(error, place);
    // A listener may have moved on, or replaced the list.
    if (!wasTarget || this._target || !this._entries.includes(entry)) {
      this.update();
    } else if (this._automatic || !this._current) {
      this._advanceFrom(place);
    } else {
      this._release(false);
      this.update();
    }
  }

  /** Another entry that uses the same composition: there is only one box for both. */
  private _twin(entry: Entry<Box>, also?: Load<Box> | null): Load<Box> | null {
    const comp = entry.load?.comp;
    if (!comp) return null;
    if (also && also !== entry.load && also.comp === comp) return also;
    const current = this._current;
    if (current && current !== entry && current.load?.comp === comp) return current.load;
    for (const other of this._entries) {
      if (other !== entry && other.load?.comp === comp && other.load.box !== null)
        return other.load;
    }
    return null;
  }

  private _drop(entry: Entry<Box>, also?: Load<Box> | null): void {
    const load = entry.load;
    if (!load) return;
    const twin = this._twin(entry, also);
    entry.load = null;
    load.dropped = true;
    if (!load.comp || twin) return;
    if (load.box !== null) this.host.unmount(load.comp, load.box);
    if (load.owned) this._destroy(load.comp);
  }

  private _destroy(comp: Composition): void {
    destroyed.add(comp);
    comp.destroy();
  }
}
