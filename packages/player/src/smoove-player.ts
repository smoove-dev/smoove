import type { Composition } from "@smoove/core";
import { CaptionLoader } from "./caption-loader.js";
import { captionAt, transcriptLines, wordsOf } from "./captions.js";
import { createDefaultControls } from "./default-controls.js";
import type { PlayerApi, PlayerState } from "./player-api.js";
import { Playlist, type PlaylistHost, type PlaylistSource } from "./playlist.js";
import { absoluteUrl, importComposition } from "./resolve.js";
import { createSignal } from "./signal.js";
import { StageBox } from "./stage-box.js";
import { VISUALLY_HIDDEN, WordsView } from "./words-view.js";

const TIMEUPDATE_INTERVAL_MS = 250;
/** Idle delay before the control bar auto-hides during playback (YouTube-style). */
const CONTROLS_HIDE_DELAY_MS = 3000;
/** Where the browser has no idle callback, prepare the next composition after this long. */
const IDLE_FALLBACK_MS = 50;
/** The longest preparing waits for the browser to be idle. */
const IDLE_TIMEOUT_MS = 1000;
const now = (): number => (typeof performance?.now === "function" ? performance.now() : Date.now());

/** Draw the current frame right away. `batchDraw` leaves a canvas empty for one frame. */
function drawNow(comp: Composition): void {
  for (const layer of comp.getLayers()) if (layer.visible()) layer.draw();
}

/**
 * `<smoove-player>` — the host element. Wraps a {@link Composition} and plays it
 * like an HTML5 `<video>`: letterbox-scales the stage to its box, supports
 * fullscreen and keyboard control, auto-renders a default control bar, and
 * exposes a Remotion-style imperative + event API.
 *
 * It is a plain custom element (not a `LitElement`) so it never re-renders over
 * its user-authored children (overlay / controls). Chrome is injected
 * imperatively; descendant controls read state through {@link PlayerApi}.
 *
 * `composition` is a property (an object), e.g. `el.composition = comp`.
 */
export class SmoovePlayer extends HTMLElement implements PlayerApi {
  static get observedAttributes(): string[] {
    return [
      "loop",
      "controls",
      "muted",
      "volume",
      "playbackrate",
      "src",
      "always-show-controls",
      "aria-hidden",
      "prepare-ahead",
      "captions",
      "announce-captions",
    ];
  }

  // --- stable, player-owned reactive state -----------------------------------
  private readonly _frame = createSignal(0);
  private readonly _playing = createSignal(false);
  private readonly _duration = createSignal(1);
  private readonly _loop = createSignal(false);
  private readonly _rate = createSignal(1);
  private readonly _volume = createSignal(1);
  private readonly _muted = createSignal(false);
  private readonly _fullscreen = createSignal(false);
  private readonly _scale = createSignal(1);
  private readonly _buffering = createSignal(false);
  private readonly _playPending = createSignal(false);
  private readonly _index = createSignal(-1);
  private readonly _count = createSignal(0);
  private readonly _caption = createSignal("");
  private readonly _captionsVisible = createSignal(false);
  private readonly _captionsAvailable = createSignal(false);

  readonly state: PlayerState = {
    frame: this._frame,
    playing: this._playing,
    duration: this._duration,
    loop: this._loop,
    rate: this._rate,
    volume: this._volume,
    muted: this._muted,
    fullscreen: this._fullscreen,
    scale: this._scale,
    buffering: this._buffering,
    playPending: this._playPending,
    index: this._index,
    count: this._count,
    caption: this._caption,
    captionsVisible: this._captionsVisible,
    captionsAvailable: this._captionsAvailable,
  };

  private _comp: Composition | null = null;
  private _unsubs: Array<() => void> = [];
  // Monotonic token guarding async `src` loads: a stale import resolving late
  // must not clobber a composition assigned by a newer `src` (or imperatively).
  private _loadSeq = 0;
  // Whether the `tabindex` on the element is ours, not the author's.
  private _addedTabStop = false;
  private _prevPlaying = false;
  // The last of the two events sent for this composition, so neither repeats.
  private _loadEvent: "waiting" | "canplay" | null = null;
  private _lastTimeupdate = 0;

  // --- captions and transcript -------------------------------------------------
  private _words: WordsView | null = null;
  /** The text of the last `captionchange`. */
  private _sentCaption = "";
  private readonly _captionLoader = new CaptionLoader((error) => {
    const index = this._index.get();
    this._emit("error", this._fromList && index >= 0 ? { error, index } : { error });
  });

  // --- playlist --------------------------------------------------------------
  private readonly _playlist = new Playlist<StageBox>(this._createPlaylistHost());
  /** The compositions in a box, on screen or prepared. */
  private readonly _boxes = new Map<StageBox, Composition>();
  /** The current composition came from the playlist, which also releases it. */
  private _fromList = false;
  /** The current composition was built for a playlist that has ended, so we destroy it. */
  private _owned: Composition | null = null;
  /** The current picture stays until the next composition is ready. */
  private _holding = false;
  /** Between two compositions: playing for the viewer, but no clock runs. */
  private _between = false;
  private _lastFrameRaf = 0;
  /** The current composition played to its end. */
  private _atEnd = false;
  /** What the page or the viewer set while no composition was there. */
  private _chosen: { volume?: number; muted?: boolean; rate?: number } = {};
  /** The viewer asked for the switch, so a screen reader hears where it went. */
  private _viewerMoved = false;
  private _status: HTMLElement | null = null;

  // --- controls auto-hide state ----------------------------------------------
  // `_active` is set by recent pointer/keyboard activity and cleared by the idle
  // timer; the bar only auto-hides while playing and none of the "keep shown"
  // conditions hold.
  private _controlsActive = false;
  private _pointerDown = false;
  private _lastPointerType = "";
  private _touchTapRevealed = false;
  private _idleTimer = 0;

  private _stage: HTMLDivElement | null = null;
  /** Where the current composition is drawn. */
  private _box: StageBox | null = null;
  private _resizeObserver: ResizeObserver | null = null;
  private _mutationObserver: MutationObserver | null = null;

  // --- public reactive accessors (PlayerApi) ---------------------------------
  get composition(): Composition | null {
    return this._comp;
  }
  set composition(c: Composition | null) {
    // An explicit assignment wins over any in-flight `src` load — invalidate it.
    this._loadSeq++;
    this._endPlaylist();
    const owned = this._owned;
    this._owned = null;
    if (c === this._comp) return;
    // Halt the outgoing composition so it stops ticking + playing audio in the
    // background — it's a long-lived instance the consumer may reuse, so we
    // reset it to a clean stopped state (frame 0) rather than leave it running.
    this.stop();
    this._unbind();
    this._comp = c ?? null;
    owned?.destroy();
    if (this.isConnected && this._comp) this._mount();
    else {
      this._syncWords(null);
      this._sendCaption();
    }
  }

  get playlist(): readonly PlaylistSource[] {
    return this._playlist.sources;
  }
  /**
   * The compositions to play in a row, as functions that build one, module URLs
   * or compositions. A new list doesn't disturb the current composition when it
   * is still in there. An empty list or `null` empties the player.
   */
  set playlist(sources: readonly PlaylistSource[] | null) {
    this._loadSeq++;
    this.toggleAttribute("loading", false);
    if (!sources || sources.length === 0) {
      this.composition = null;
      this._box?.clear();
      return;
    }
    this._count.set(sources.length);
    this._playlist.set(sources);
    this._syncList();
    if (!this.isConnected) return;
    this._ensureStatus();
    this._playlist.start();
  }

  next(): void {
    this._playlist.step(1);
  }

  previous(): void {
    this._playlist.step(-1);
  }

  goTo(index: number): void {
    this._playlist.goTo(index);
  }

  get fps(): number {
    return this._comp?.fps ?? 0;
  }

  // --- convenience attribute-backed properties -------------------------------
  get loop(): boolean {
    return this.hasAttribute("loop");
  }
  set loop(v: boolean) {
    this.toggleAttribute("loop", v);
  }
  get controls(): boolean {
    return this.hasAttribute("controls");
  }
  set controls(v: boolean) {
    this.toggleAttribute("controls", v);
  }
  /** When set, the control bar never auto-hides (opts out of the idle-hide). */
  get alwaysShowControls(): boolean {
    return this.hasAttribute("always-show-controls");
  }
  set alwaysShowControls(v: boolean) {
    this.toggleAttribute("always-show-controls", v);
  }
  get autoPlay(): boolean {
    return this.hasAttribute("autoplay");
  }
  set autoPlay(v: boolean) {
    this.toggleAttribute("autoplay", v);
  }
  get clickToPlay(): boolean {
    return !this.hasAttribute("no-click-to-play");
  }
  get spaceKey(): boolean {
    return !this.hasAttribute("no-space-key");
  }
  get keyboard(): boolean {
    return !this.hasAttribute("no-keyboard");
  }
  get doubleClickFullscreen(): boolean {
    return this.hasAttribute("double-click-fullscreen");
  }
  get initialFrame(): number {
    const a = this.getAttribute("initialframe");
    return a == null ? 0 : Number(a);
  }
  get src(): string | null {
    return this.getAttribute("src");
  }
  set src(v: string | null) {
    if (v == null) this.removeAttribute("src");
    else this.setAttribute("src", v);
  }
  // --- lifecycle -------------------------------------------------------------
  connectedCallback(): void {
    // Without a role, screen readers may ignore the author's `aria-label`.
    if (!this.hasAttribute("role")) this.setAttribute("role", "group");
    this._syncTabStop();
    this._ensureChrome();

    this._resizeObserver ??= new ResizeObserver(() => this._layout());
    this._resizeObserver.observe(this);

    this._mutationObserver ??= new MutationObserver(() => this._reconcileControls());
    this._mutationObserver.observe(this, { childList: true });

    document.addEventListener("fullscreenchange", this._onFullscreenChange);
    // Moving the element ends fullscreen while it isn't listening.
    this._onFullscreenChange();
    this.addEventListener("keydown", this._onKeyDown);

    // Controls auto-hide: any activity inside the player keeps the bar up.
    this.addEventListener("pointermove", this._onControlsActivity);
    this.addEventListener("pointerenter", this._onControlsActivity);
    this.addEventListener("pointerleave", this._onPointerLeave);
    this.addEventListener("pointerdown", this._onPointerDown);
    this.addEventListener("focusin", this._onFocusChange);
    this.addEventListener("focusout", this._onFocusChange);

    this.addEventListener("click", this._onItemButton, { capture: true });
    this.addEventListener("click", this._afterItemButton);

    if (this._playlist.count > 0) {
      if (this._comp) this._mount();
      this._ensureStatus();
      this._playlist.start();
    } else if (this._comp) this._mount();
    // A composition assigned imperatively before connect wins; otherwise honor
    // a declarative `src`.
    else if (this.src) this._loadFromSrc(this.src);
    this._reconcileControls();
    this._syncControlsVisibility();
  }

  disconnectedCallback(): void {
    this._cancelSwitch();
    this._unbind();
    this._playlist.stop();
    this.removeEventListener("click", this._onItemButton, { capture: true });
    this.removeEventListener("click", this._afterItemButton);
    this._resizeObserver?.disconnect();
    this._mutationObserver?.disconnect();
    document.removeEventListener("fullscreenchange", this._onFullscreenChange);
    this.removeEventListener("keydown", this._onKeyDown);
    this.removeEventListener("pointermove", this._onControlsActivity);
    this.removeEventListener("pointerenter", this._onControlsActivity);
    this.removeEventListener("pointerleave", this._onPointerLeave);
    this.removeEventListener("pointerdown", this._onPointerDown);
    this.removeEventListener("focusin", this._onFocusChange);
    this.removeEventListener("focusout", this._onFocusChange);
    window.removeEventListener("pointerup", this._onWindowPointerUp);
    window.removeEventListener("pointercancel", this._onWindowPointerUp);
    clearTimeout(this._idleTimer);
    this._stage?.removeEventListener("click", this._onStageClick);
    this._stage?.removeEventListener("dblclick", this._onStageDblClick);

    // A removed player must not keep working in the background. We never destroy
    // the composition: `src` usually resolves to a cached ES-module singleton, so
    // destroying it would leave a reconnect (or a second player with the same
    // `src`) reusing a dead husk. Instead rewind it to the start (stop) and
    // release its media sources (suspend) so it stops both ticking and
    // downloading/decoding video/audio. A reconnect re-acquires via `_mount`.
    this._comp?.stop();
    this._comp?.suspend();
    // We no longer listen to it, and a playlist that comes back plays on if these
    // still say so.
    this._playing.set(false);
    this._prevPlaying = false;

    this._words?.remove();
    this._words = null;
    this._syncWords(null);
    this._sentCaption = "";

    // Drop the injected chrome so a reconnect rebuilds a fresh stage.
    this._stage?.remove();
    this._stage = null;
    this._box?.remove();
    this._boxes.clear();

    // What a playlist built can be built again. Moving the element also removes
    // it, so look again once that would be done.
    if (this._playlist.count > 0) setTimeout(() => this._releasePlaylist());
  }

  /** Free what the playlist holds, unless the player is back on the page. */
  private _releasePlaylist(): void {
    if (this.isConnected || this._playlist.count === 0) return;
    this._chosen = {
      volume: this._volume.get(),
      muted: this._muted.get(),
      rate: this._rate.get(),
    };
    this._playlist.releaseAll();
    if (this._fromList) this._comp = null;
    this._fromList = false;
  }

  attributeChangedCallback(name: string, _old: string | null, value: string | null): void {
    // `src` is handled before the early-return below: it loads a composition
    // rather than configuring an existing one, so it must run even when none is
    // mounted yet.
    if (name === "src") {
      if (this.isConnected && value) {
        this._endPlaylist();
        this._loadFromSrc(value);
      }
      return;
    }
    if (name === "prepare-ahead") {
      this._playlist.update();
      return;
    }
    if (name === "loop" && this._playlist.count > 0) {
      this._syncList();
      this._playlist.update();
      return;
    }
    // Visibility-only attribute — recompute without needing a mounted composition.
    if (name === "always-show-controls") {
      this._syncControlsVisibility();
      return;
    }
    if (name === "captions" || name === "announce-captions") {
      this._presentCaption();
      return;
    }
    if (name === "aria-hidden") {
      if (this.isConnected) this._syncTabStop();
      return;
    }
    const comp = this._comp;
    if (!comp) return;
    switch (name) {
      case "loop":
        comp.setLoop(this.loop);
        break;
      case "muted":
        comp.mixer.setMuted(this.hasAttribute("muted"));
        break;
      case "volume":
        if (this.hasAttribute("volume")) comp.mixer.setVolume(Number(this.getAttribute("volume")));
        break;
      case "playbackrate":
        if (this.hasAttribute("playbackrate"))
          comp.setPlaybackRate(Number(this.getAttribute("playbackrate")));
        break;
      case "controls":
        this._reconcileControls();
        this._syncControlsVisibility();
        break;
    }
  }

  /** Be a tab stop unless hidden from screen readers. Leaves the author's `tabindex` alone. */
  private _syncTabStop(): void {
    if (this.getAttribute("aria-hidden") !== "true") {
      if (this.hasAttribute("tabindex")) return;
      this.setAttribute("tabindex", "0");
      this._addedTabStop = true;
    } else if (this._addedTabStop) {
      if (this.getAttribute("tabindex") === "0") this.removeAttribute("tabindex");
      this._addedTabStop = false;
    }
  }

  // --- chrome / mounting -----------------------------------------------------
  private _ensureChrome(): void {
    if (this._stage) return;
    // Essential structural styles are applied inline so the player works with
    // zero CSS imported (headless). The opt-in stylesheet only adds cosmetics
    // (control bar, colors, overlay). The host needs a positioning context for
    // the absolutely-positioned stage; only set it if the page hasn't.
    if (getComputedStyle(this).position === "static") this.style.position = "relative";
    const stage = document.createElement("div");
    stage.className = "smoove-player__stage";
    // A canvas has nothing to read. The label is on the player.
    stage.setAttribute("aria-hidden", "true");
    stage.style.cssText = "position:absolute;inset:0;overflow:hidden";
    this.insertBefore(stage, this.firstChild);
    this._stage = stage;
    this._words = new WordsView(stage);
    this._presentCaption();
    // The playlist knows the box of the current composition, so a player that
    // comes back keeps it.
    if (this._box) this._box.attach(stage);
    else this._box = new StageBox(stage);
    stage.addEventListener("click", this._onStageClick);
    stage.addEventListener("dblclick", this._onStageDblClick);
  }

  private _mount(): void {
    const comp = this._comp;
    if (!comp) return;
    this._ensureChrome();
    if (!this._box) return;

    this._box.mount(comp);
    this._boxes.set(this._box, comp);

    // Re-acquire media sources released while the player was disconnected
    // (no-op on a first mount). Mirrors the `stop()` + `suspend()` on disconnect.
    comp.resume();

    // A composition of a playlist has the player's settings already.
    if (!this._fromList) this._applyAttributes(comp);

    this._seedState(comp);
    this._playing.set(comp.isPlaying.get());
    this._prevPlaying = comp.isPlaying.get();
    this._loadEvent = null;

    // Before listening to it: `_syncBuffering` reports the wait, at the right moment.
    this._captionLoader.start(comp);
    this._syncWords(comp);
    this._bind(comp);

    // Load at the start (or an explicit `initialframe`) — a reused composition
    // instance may carry a playhead from a previous mount.
    comp.setFrame(this._fromList ? 0 : this.initialFrame);
    comp.refresh();
    this._sendCaption();
    this._layout();
    this._syncControlsVisibility();
    // Loading may have started, or ended, before the player got the composition.
    this._syncBuffering(comp);

    if (this.autoPlay) {
      try {
        this.play();
      } catch (error) {
        this._emit("error", { error });
      }
    }
  }

  /** Apply the element's config onto the composition. */
  private _applyAttributes(comp: Composition): void {
    if (this.hasAttribute("loop")) comp.setLoop(true);
    if (this.hasAttribute("muted")) comp.mixer.setMuted(true);
    if (this.hasAttribute("volume")) comp.mixer.setVolume(Number(this.getAttribute("volume")));
    if (this.hasAttribute("playbackrate"))
      comp.setPlaybackRate(Number(this.getAttribute("playbackrate")));
  }

  /** Seed the stable signals from the live composition. */
  private _seedState(comp: Composition): void {
    this._frame.set(comp.frame.get());
    this._duration.set(comp.durationInFrames.get());
    this._loop.set(this._listLoops() ? this.loop : comp.loop.get());
    this._rate.set(comp.playbackRate.get());
    this._volume.set(comp.mixer.volume.get());
    this._muted.set(comp.mixer.muted.get());
  }

  /** Report whether the composition still loads: `waiting` when it does, else `canplay`. */
  private _syncBuffering(comp: Composition): void {
    // The player waits for another composition.
    if (this._holding) return;
    const buffering = comp.isBuffering.get();
    this._buffering.set(buffering);
    const event = buffering ? "waiting" : "canplay";
    if (event === this._loadEvent) return;
    this._loadEvent = event;
    this._emit(event, { frame: comp.frame.get() }, false);
  }

  private _bind(comp: Composition): void {
    this._playPending.set(comp.isPlayPending.get());
    this._unsubs.push(
      comp.buffer.subscribe((state) => {
        // Only a destroyed composition goes back to idle.
        if (state === "idle") this._buffering.set(false);
        else this._syncBuffering(comp);
      }),
      comp.isPlayPending.subscribe((pending) => {
        if (!this._holding) this._playPending.set(pending);
      }),
      comp.frame.subscribe((frame) => {
        this._frame.set(frame);
        this._syncCaption(comp);
        this._sendCaption();
        this._emit("frameupdate", { frame }, false);
        const t = now();
        const last = comp.durationInFrames.get() - 1;
        if (t - this._lastTimeupdate >= TIMEUPDATE_INTERVAL_MS || frame >= last || frame <= 0) {
          this._lastTimeupdate = t;
          const fps = comp.fps;
          const total = comp.durationInFrames.get();
          this._emit("timeupdate", {
            frame,
            time: fps > 0 ? frame / fps : 0,
            durationInFrames: total,
            durationInSeconds: fps > 0 ? total / fps : 0,
          });
        }
      }),
      comp.isPlaying.subscribe((playing) => {
        const frame = comp.frame.get();
        // Stopped only until the next composition is ready.
        if (!playing && this._holding) return;
        if (!playing && this._playlist.count > 0 && this._fromList && this._prevPlaying) {
          const forward = comp.playbackRate.get() > 0;
          if (forward ? frame >= comp.durationInFrames.get() - 1 : frame <= 0) {
            this._onItemEnd(comp, forward);
            return;
          }
        }
        this._playing.set(playing);
        this._onPlayingChange(playing);
        if (playing && !this._prevPlaying) {
          this._emit("play", { frame });
        } else if (!playing && this._prevPlaying) {
          const last = comp.durationInFrames.get() - 1;
          const rate = comp.playbackRate.get();
          const ended =
            !comp.loop.get() && ((rate > 0 && frame >= last) || (rate < 0 && frame <= 0));
          this._emit(ended ? "ended" : "pause", { frame });
        }
        this._prevPlaying = playing;
      }),
      wordsOf(comp).captions.subscribe(() => {
        this._syncWords(comp);
        this._sendCaption();
      }),
      wordsOf(comp).transcript.subscribe(() => this._syncWords(comp)),
      comp.durationInFrames.subscribe((d) => this._duration.set(d)),
      comp.loop.subscribe((l) => {
        if (!this._listLoops()) this._loop.set(l);
      }),
      comp.playbackRate.subscribe((rate) => {
        this._rate.set(rate);
        this._emit("ratechange", { playbackRate: rate });
      }),
      comp.mixer.volume.subscribe((volume) => {
        this._volume.set(volume);
        this._emit("volumechange", { volume });
      }),
      comp.mixer.muted.subscribe((muted) => {
        this._muted.set(muted);
        this._emit("mutechange", { muted });
      }),
    );
  }

  private _unbind(): void {
    for (const u of this._unsubs) u();
    this._unsubs = [];
    this._captionLoader.stop();
    this._buffering.set(false);
    this._playPending.set(false);
  }

  // --- captions and transcript -------------------------------------------------
  /** Bring the words on the page in line with the composition. */
  private _syncWords(comp: Composition | null): void {
    const words = comp && wordsOf(comp);
    const captions = words?.captions.get() ?? [];
    this._captionsAvailable.set(captions.length > 0);
    this._words?.setTranscript(transcriptLines(words?.transcript.get() ?? null, captions));
    this._syncCaption(comp);
  }

  private _syncCaption(comp: Composition | null): void {
    this._caption.set(comp ? captionAt(wordsOf(comp).captions.get(), comp.frame.get()) : "");
    this._presentCaption();
  }

  /** Show the caption, and have it read aloud, as the attributes say. */
  private _presentCaption(): void {
    const visible = this.hasAttribute("captions");
    this._captionsVisible.set(visible);
    const text = this._caption.get();
    this._words?.setCaption(visible ? text : null);
    this._words?.announce(this.hasAttribute("announce-captions") ? text : null);
  }

  /** Tell the page when the text is another one than it knows. */
  private _sendCaption(): void {
    const text = this._caption.get();
    if (text === this._sentCaption) return;
    this._sentCaption = text;
    this._emit("captionchange", { text, frame: this.getCurrentFrame() }, false);
  }

  // --- playlist --------------------------------------------------------------
  private _createPlaylistHost(): PlaylistHost<StageBox> {
    const player = this;
    return {
      get loop() {
        return player.loop;
      },
      get prepareAhead() {
        const ahead = Number(player.getAttribute("prepare-ahead") ?? 1);
        return Number.isFinite(ahead) ? ahead : 1;
      },
      get initialFrame() {
        return player.initialFrame;
      },
      whenIdle: (run) => {
        if (typeof requestIdleCallback !== "function") {
          const timer = setTimeout(run, IDLE_FALLBACK_MS);
          return () => clearTimeout(timer);
        }
        const id = requestIdleCallback(run, { timeout: IDLE_TIMEOUT_MS });
        return () => cancelIdleCallback(id);
      },
      mount: (comp, frame) => this._mountHidden(comp, frame),
      draw: (comp, box) => {
        box.layout(comp, ...this._space());
        drawNow(comp);
      },
      rewind: (comp) => {
        comp.stop();
        drawNow(comp);
      },
      unmount: (comp, box) => {
        if (box.holds(comp)) {
          comp.stop();
          comp.suspend();
        }
        this._boxes.delete(box);
        box.remove();
      },
      show: (comp, box, index, previousIndex) => this._show(comp, box, index, previousIndex),
      restart: () => this._restart(),
      hold: () => this._hold(),
      release: (playOn) => this._release(playOn),
      failed: (error, index) => this._emit("error", { error, index }),
      finished: () => this._onListEnd(),
    };
  }

  /** The list repeats, not the composition. A list of one repeats its composition. */
  private _listLoops(): boolean {
    return this._playlist.count > 1;
  }

  /** Bring the live state and the composition's own loop in line with the list. */
  private _syncList(): void {
    this._count.set(this._playlist.count);
    this._index.set(this._playlist.index);
    if (this._listLoops()) {
      if (this._fromList) this._comp?.setLoop(false);
      this._loop.set(this.loop);
    } else if (this._comp) {
      if (this._fromList) this._comp.setLoop(this.loop);
      this._loop.set(this._comp.loop.get());
    }
  }

  private _mountHidden(comp: Composition, frame: number): StageBox {
    // The page may put the composition that is on screen in the list.
    const current = comp === this._comp ? this._box : null;
    const box = current ?? new StageBox(this._stage as HTMLDivElement);
    try {
      if (!current) {
        box.hidden = true;
        box.mount(comp);
        this._boxes.set(box, comp);
      }
      comp.resume();
      comp.setFrame(frame);
      comp.refresh();
      box.layout(comp, ...this._space());
      void wordsOf(comp).warmUp();
    } catch (error) {
      if (!current) {
        this._boxes.delete(box);
        box.remove();
      }
      throw error;
    }
    return box;
  }

  /** Swap what is on screen. Everything happens in one step, so no frame is blank. */
  private _show(comp: Composition, box: StageBox, index: number, previousIndex: number): void {
    const old = this._comp;
    const oldBox = this._box;
    const plays = this._wantsToPlay();
    this._cancelSwitch();
    // First, so that the page doesn't hear the old one stop.
    this._unbind();

    if (old) {
      comp.mixer.setVolume(this._volume.get());
      comp.mixer.setMuted(this._muted.get());
      comp.setPlaybackRate(this._rate.get());
    } else {
      this._applyAttributes(comp);
      const { volume, muted, rate } = this._chosen;
      if (volume !== undefined) comp.mixer.setVolume(volume);
      if (muted !== undefined) comp.mixer.setMuted(muted);
      if (rate !== undefined) comp.setPlaybackRate(rate);
    }
    this._chosen = {};

    if (box !== oldBox) {
      box.hidden = false;
      if (oldBox) oldBox.hidden = true;
      // The playlist looks after its own.
      if (!this._fromList && oldBox) this._leaveSingle(old, oldBox);
    } else if (this._fromList) {
      // The same composition twice in a row.
      comp.stop();
      drawNow(comp);
    }
    this._comp = comp;
    this._box = box;
    this._fromList = true;
    this._atEnd = false;
    this._loadEvent = null;
    this._between = plays;

    this._syncList();
    this._seedState(comp);
    this._captionLoader.start(comp);
    this._syncWords(comp);
    this._bind(comp);
    this._layout();
    if (this._status) {
      this._status.textContent = this._viewerMoved ? `${index + 1} of ${this._playlist.count}` : "";
    }
    this._viewerMoved = false;

    const isCurrent = (): boolean => this._comp === comp && this._index.get() === index;
    this._emit("itemchange", { index, previousIndex, composition: comp });
    // A listener may have moved on, or paused.
    if (isCurrent()) this._sendCaption();
    if (isCurrent()) this._syncBuffering(comp);
    if (isCurrent() && this._between && !this._holding) {
      this._between = false;
      this._startComp();
    }
    this._syncControlsVisibility();
  }

  /** Let go of a composition that the page set before it set a playlist. */
  private _leaveSingle(comp: Composition | null, box: StageBox): void {
    if (comp && box.holds(comp)) {
      comp.stop();
      comp.suspend();
    }
    if (comp && comp === this._owned) comp.destroy();
    this._owned = null;
    this._boxes.delete(box);
    box.remove();
  }

  private _wantsToPlay(): boolean {
    if (this._holding) return this._playPending.get();
    return this._between || this._playing.get() || this._playPending.get();
  }

  /** Run the clock of the current composition, for a viewer who is already playing. */
  private _startComp(): void {
    this.play();
    // It may wait for files of its own.
    if (!this._holding) this._playing.set(this.isPlaying());
  }

  private _hold(): void {
    if (this._holding) return;
    // `autoplay` starts the first composition of a list.
    const plays = this._wantsToPlay() || (this._playlist.index < 0 && this.autoPlay);
    this._cancelSwitch();
    this._holding = true;
    this._comp?.pause();
    this._playing.set(false);
    this._onPlayingChange(false);
    this._playPending.set(plays);
    this._buffering.set(true);
    if (this._loadEvent === "waiting") return;
    this._loadEvent = "waiting";
    this._emit("waiting", { frame: this.getCurrentFrame() }, false);
  }

  private _release(playOn: boolean): void {
    const plays = this._playPending.get();
    this._viewerMoved = false;
    this._cancelSwitch();
    const comp = this._comp;
    if (!comp) return;
    this._syncBuffering(comp);
    if (!playOn) this._stopped("pause");
    else if (plays) this._startComp();
  }

  private _restart(): void {
    const comp = this._comp;
    if (!comp) return;
    const plays = this._wantsToPlay();
    this._viewerMoved = false;
    this._cancelSwitch();
    this._atEnd = false;
    comp.setFrame(0);
    this._syncBuffering(comp);
    if (plays) this._startComp();
  }

  /** Forget a switch that waits, or that waits for the last frame to be seen. */
  private _cancelSwitch(): void {
    cancelAnimationFrame(this._lastFrameRaf);
    this._lastFrameRaf = 0;
    this._between = false;
    if (!this._holding) return;
    this._holding = false;
    this._playPending.set(false);
    this._buffering.set(false);
  }

  /** Playback is over for the viewer. Says so once. */
  private _stopped(event: "pause" | "ended" | null): void {
    const wasPlaying = this._prevPlaying;
    this._prevPlaying = false;
    this._playing.set(false);
    this._onPlayingChange(false);
    if (event && (wasPlaying || event === "ended")) {
      this._emit(event, { frame: this.getCurrentFrame() });
    }
  }

  private _onItemEnd(comp: Composition, forward: boolean): void {
    this._atEnd = true;
    this._viewerMoved = false;
    const index = this._playlist.index;
    const movesOn =
      forward && !this.hasAttribute("no-auto-advance") && (this._playlist.canAdvance || this.loop);
    if (!movesOn) {
      this._stopped(null);
      this._emit("itemended", { index });
      const last = this._playlist.index === this._playlist.count - 1 || !this._playlist.canAdvance;
      if (forward && last && !this.loop && this._comp === comp && this._atEnd) {
        this._emit("ended", { frame: this.getCurrentFrame() });
      }
      return;
    }
    this._between = true;
    this._emit("itemended", { index });
    if (!this._between || this._comp !== comp || !this._atEnd) return;

    // The last frame is drawn in the next animation frame, so that one has to be
    // painted before we switch. It also stays as long as every other frame.
    const since = now();
    const length = 1000 / (comp.fps * comp.playbackRate.get());
    let frames = 0;
    const wait = (): void => {
      frames++;
      if (frames < 2 || now() - since < length) {
        this._lastFrameRaf = requestAnimationFrame(wait);
        return;
      }
      this._lastFrameRaf = 0;
      this._playlist.advance();
    };
    this._lastFrameRaf = requestAnimationFrame(wait);
  }

  /** Nothing is left to move on to. */
  private _onListEnd(): void {
    this._cancelSwitch();
    const comp = this._comp;
    if (!comp || !this._fromList) {
      this._stopped("pause");
      return;
    }
    this._atEnd = true;
    this._syncBuffering(comp);
    this._stopped("ended");
  }

  /** `play()` when the current composition is over. */
  private _playAfterEnd(): void {
    this._between = true;
    const last = this._playlist.index === this._playlist.count - 1;
    if (this.hasAttribute("no-auto-advance") && !last) this._restart();
    else if (this._playlist.canAdvance && !last) this._playlist.advance();
    else this._playlist.goTo(0);
  }

  /** The current composition stays, as if it had been set on its own. */
  private _endPlaylist(): void {
    if (this._playlist.count === 0) return;
    if (this._holding) this._release(true);
    else if (this._between) this.pause();
    const shown = this._playlist.close();
    if (shown?.owned) this._owned = shown.comp;
    this._fromList = false;
    this._atEnd = false;
    this._chosen = {};
    if (this._status) this._status.textContent = "";
    this._syncList();
  }

  /** Before a click reaches a button. */
  private _onItemButton = (e: Event): void => {
    const target = e.target as Element | null;
    if (target?.closest("smoove-player-previous-button, smoove-player-next-button")) {
      this._viewerMoved = true;
    }
  };

  /** After it: only a switch that still waits has something to say later. */
  private _afterItemButton = (): void => {
    if (!this._holding) this._viewerMoved = false;
  };

  /** Where a screen reader hears the place in the list. It has to exist before its text. */
  private _ensureStatus(): void {
    if (this._status?.parentElement === this) return;
    const status = document.createElement("div");
    status.setAttribute("role", "status");
    status.className = "smoove-player__status";
    status.style.cssText = `${VISUALLY_HIDDEN};white-space:nowrap`;
    this.appendChild(status);
    this._status = status;
  }

  // --- remote loading --------------------------------------------------------
  /**
   * Dynamically import a remote ESM module and mount its default export. The
   * default export may be a {@link Composition}, a factory returning one (sync
   * or async), or a factory resolving to `{ default: Composition }`.
   *
   * Loads are race-guarded with {@link _loadSeq}: a stale import resolving after
   * a newer `src` — or an imperative `composition =` — is discarded.
   */
  private async _loadFromSrc(rawSrc: string): Promise<void> {
    const seq = ++this._loadSeq;
    let url: string;
    try {
      url = absoluteUrl(rawSrc);
    } catch (error) {
      this._emit("error", { error });
      return;
    }
    this.toggleAttribute("loading", true);
    this._emit("loadstart", { src: url });
    try {
      const comp = await importComposition(url);
      if (seq !== this._loadSeq) return; // superseded by a newer load/assignment
      this.toggleAttribute("loading", false);
      this.composition = comp;
      this._emit("loaded", { src: url, composition: comp });
    } catch (error) {
      if (seq !== this._loadSeq) return;
      this.toggleAttribute("loading", false);
      this._emit("error", { error });
    }
  }

  // --- layout / fullscreen ---------------------------------------------------
  private _layout(): void {
    for (const [box, comp] of this._boxes) {
      if (box !== this._box) this._layoutHidden(box, comp);
    }
    const comp = this._comp;
    const scale = comp && this._box?.layout(comp, ...this._space())?.scale;
    if (scale && scale !== this._scale.get()) {
      this._scale.set(scale);
      this._emit("scalechange", { scale });
    }
    this._words?.layout(this.clientHeight, this._barHeight());
  }

  /** A prepared composition can be shown at any time, so it never waits for its draw. */
  private _layoutHidden(box: StageBox, comp: Composition): void {
    if (box.layout(comp, ...this._space())?.repainted) drawNow(comp);
  }

  /**
   * How much of the bottom the control bar takes, also while it is faded out, so
   * that captions don't jump. A bar somewhere else is not in their way.
   */
  private _barHeight(): number {
    const bar = this.querySelector<HTMLElement>(":scope > smoove-player-controls");
    if (!bar || bar.offsetTop < this.clientHeight / 2) return 0;
    return this.clientHeight - bar.offsetTop;
  }

  private _space(): [width: number, height: number, maxPixelRatio: number] {
    return [this.clientWidth, this.clientHeight, this._maxPixelRatio];
  }

  /** Author-facing cap on the render pixel ratio. Defaults to the device ratio. */
  private get _maxPixelRatio(): number {
    const dpr = typeof globalThis !== "undefined" ? globalThis.devicePixelRatio || 1 : 1;
    const attr = this.getAttribute("max-pixel-ratio");
    const parsed = attr == null ? Number.NaN : Number(attr);
    return Number.isFinite(parsed) && parsed > 0 ? Math.min(parsed, dpr) : dpr;
  }

  private _onFullscreenChange = (): void => {
    const fs = this.isFullscreen();
    // The browser reports changes of every element in the document.
    if (fs === this._fullscreen.get()) return;
    this._fullscreen.set(fs);
    this.toggleAttribute("fullscreen", fs);
    this._emit("fullscreenchange", { isFullscreen: fs }, false);
    this._layout();
  };

  // --- interaction -----------------------------------------------------------
  private _onStageClick = (): void => {
    // On touch while playing, a tap toggles the control bar instead of pausing:
    // a tap that reveals hidden controls must not also pause. `_touchTapRevealed`
    // captured (in `_onPointerDown`) whether the bar was hidden when the tap
    // began, before activity re-showed it. Paused taps still play as normal.
    if (this._lastPointerType === "touch" && this._playing.get()) {
      if (!this._touchTapRevealed) this._hideControlsNow();
      return;
    }
    if (this.clickToPlay) this.toggle();
  };

  private _onStageDblClick = (): void => {
    if (this.doubleClickFullscreen) this.toggleFullscreen();
  };

  private _onKeyDown = (e: KeyboardEvent): void => {
    // Any key reveals the controls (and resets the idle timer), even keys this
    // player doesn't otherwise handle.
    this._onControlsActivity();
    if (!this.keyboard) return;
    const target = e.target as HTMLElement | null;
    if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
    switch (e.key) {
      case " ":
        if (this.spaceKey) {
          e.preventDefault();
          this.toggle();
        }
        break;
      case "ArrowLeft":
        e.preventDefault();
        this.stepBy(-1);
        break;
      case "ArrowRight":
        e.preventDefault();
        this.stepBy(1);
        break;
      case "f":
      case "F":
        this.toggleFullscreen();
        break;
      case "n":
      case "N":
      case "p":
      case "P":
        if (e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
          this._viewerMoved = true;
          if (e.key.toLowerCase() === "n") this.next();
          else this.previous();
          this._afterItemButton();
        }
        break;
      case "c":
      case "C":
        // Not when someone copies text.
        if (this._captionsAvailable.get() && !e.ctrlKey && !e.metaKey && !e.altKey) {
          this.toggleCaptions();
        }
        break;
      case "l":
      case "L":
        this.toggleLoop();
        break;
    }
  };

  private _reconcileControls(): void {
    if (!this.isConnected) return;
    const hasUserControls = Array.from(this.children).some(
      (c) => c.tagName === "SMOOVE-PLAYER-CONTROLS" && !c.hasAttribute("data-smoove-default"),
    );
    const existingDefault = this.querySelector(
      ":scope > smoove-player-controls[data-smoove-default]",
    );
    if (this.controls && !hasUserControls) {
      if (!existingDefault) this.appendChild(createDefaultControls());
    } else if (existingDefault) {
      existingDefault.remove();
    }
    // Its buttons render a moment later, and captions stay above it.
    const bar = this.querySelector(":scope > smoove-player-controls");
    if (bar) this._resizeObserver?.observe(bar);
    this._words?.layout(this.clientHeight, this._barHeight());
    this._syncControlsVisibility();
  }

  // --- controls auto-hide ----------------------------------------------------
  /** Register activity: reveal the bar and (re)arm the idle-hide timer. */
  private _onControlsActivity = (): void => {
    this._controlsActive = true;
    this._armIdleTimer();
    this._syncControlsVisibility();
  };

  private _onPointerLeave = (e: PointerEvent): void => {
    // A touch "leave" fires when the finger lifts — ignore it. Only a real mouse
    // leaving the player should drop activity and let the bar hide.
    if (e.pointerType === "touch") return;
    this._hideControlsNow();
  };

  private _onPointerDown = (e: PointerEvent): void => {
    this._lastPointerType = e.pointerType;
    // Capture whether the bar was hidden as the tap began, before activity
    // re-shows it — the stage click handler needs the pre-tap state.
    this._touchTapRevealed = e.pointerType === "touch" && this.hasAttribute("controls-hidden");
    this._pointerDown = true;
    window.addEventListener("pointerup", this._onWindowPointerUp);
    window.addEventListener("pointercancel", this._onWindowPointerUp);
    this._onControlsActivity();
  };

  private _onWindowPointerUp = (): void => {
    this._pointerDown = false;
    window.removeEventListener("pointerup", this._onWindowPointerUp);
    window.removeEventListener("pointercancel", this._onWindowPointerUp);
    this._onControlsActivity();
  };

  private _onFocusChange = (): void => {
    this._syncControlsVisibility();
  };

  private _armIdleTimer(): void {
    clearTimeout(this._idleTimer);
    this._idleTimer = window.setTimeout(() => {
      this._controlsActive = false;
      this._syncControlsVisibility();
    }, CONTROLS_HIDE_DELAY_MS);
  }

  private _hideControlsNow(): void {
    this._controlsActive = false;
    clearTimeout(this._idleTimer);
    this._syncControlsVisibility();
  }

  private _onPlayingChange(playing: boolean): void {
    // On play, flash the bar visible then let it idle-hide; on pause, show it.
    if (playing) this._onControlsActivity();
    else this._hideControlsNow();
  }

  /**
   * Reflect a `controls-hidden` attribute per the YouTube-style rule: the bar
   * (and mouse cursor, via CSS) hide only while playing and idle. It stays shown
   * when paused, when `always-show-controls` is set, on recent activity, while a
   * pointer is down (scrubbing), or while the bar is hovered or holds focus.
   */
  private _syncControlsVisibility(): void {
    const controlsEl = this.querySelector(":scope > smoove-player-controls");
    const show =
      this.alwaysShowControls ||
      !controlsEl ||
      !this._playing.get() ||
      this._controlsActive ||
      this._pointerDown ||
      this._matches(controlsEl, ":hover") ||
      this._hasKeyboardFocus(controlsEl);
    this.toggleAttribute("controls-hidden", !show);
  }

  /**
   * True only when a control holds *keyboard* focus (`:focus-visible`). A mouse
   * click leaves the clicked control focused but not focus-visible, so clicking
   * play and moving away lets the bar idle-hide instead of pinning it open.
   */
  private _hasKeyboardFocus(controlsEl: Element): boolean {
    const active = document.activeElement;
    return active != null && controlsEl.contains(active) && this._matches(active, ":focus-visible");
  }

  private _matches(el: Element, selector: string): boolean {
    try {
      return el.matches(selector);
    } catch {
      return false;
    }
  }

  /**
   * `bubbles: false` keeps the event on the player. It turns `composed` off too:
   * a composed event reaches the hosts of shadow roots even when it doesn't bubble.
   */
  private _emit(type: string, detail: unknown, bubbles = true): void {
    this.dispatchEvent(new CustomEvent(type, { detail, bubbles, composed: bubbles }));
  }

  // --- imperative API (PlayerApi) --------------------------------------------
  play(): void {
    if (this._holding) {
      this._playPending.set(true);
      return;
    }
    const comp = this._comp;
    if (!comp || this._between) return;
    if (this._atEnd && this._playlist.count > 0 && comp.playbackRate.get() > 0) {
      this._playAfterEnd();
      return;
    }
    // Reverse playback from the start would immediately stop — jump to the end.
    if (comp.playbackRate.get() < 0 && comp.frame.get() <= 0) {
      comp.setFrame(comp.durationInFrames.get() - 1);
    }
    try {
      comp.play();
    } catch (error) {
      this._emit("error", { error });
    }
  }

  pause(): void {
    if (this._holding || this._between) {
      this._between = false;
      cancelAnimationFrame(this._lastFrameRaf);
      this._playPending.set(false);
      this._stopped("pause");
      return;
    }
    // A switched composition can wait for its captions while the viewer plays on.
    const plays = this._prevPlaying && this._playPending.get();
    this._comp?.pause();
    if (plays) this._stopped("pause");
  }

  toggle(): void {
    if (this.isPlaying() || this._playPending.get()) this.pause();
    else this.play();
  }

  stop(): void {
    if (this._holding || this._between || this._playPending.get()) this.pause();
    this._atEnd = false;
    this._comp?.stop();
  }

  seekTo(frame: number): void {
    const comp = this._comp;
    if (!comp) return;
    comp.setFrame(frame);
    if (comp.frame.get() < comp.durationInFrames.get() - 1) this._atEnd = false;
    // The viewer went back before the next composition was there: play on from here.
    if (this._between && !this._atEnd) {
      this._between = false;
      cancelAnimationFrame(this._lastFrameRaf);
      this._lastFrameRaf = 0;
      this._startComp();
    }
    this._emit("seeked", { frame: comp.frame.get() });
  }

  stepBy(delta: number): void {
    const comp = this._comp;
    if (!comp) return;
    this.seekTo(comp.frame.get() + delta);
  }

  setProps(props: Record<string, unknown>): void {
    this._comp?.setProps(props);
  }

  getCurrentFrame(): number {
    return this._comp?.frame.get() ?? 0;
  }

  isPlaying(): boolean {
    return this._between || (this._comp?.isPlaying.get() ?? false);
  }

  setVolume(volume: number): void {
    if (this._comp) this._comp.mixer.setVolume(volume);
    else if (this._playlist.count > 0) {
      this._chosen.volume = Math.max(0, Math.min(1, volume));
      this._volume.set(this._chosen.volume);
    }
  }

  getVolume(): number {
    return this._comp?.mixer.volume.get() ?? this._volume.get();
  }

  mute(): void {
    this.setMuted(true);
  }

  unmute(): void {
    this.setMuted(false);
  }

  setMuted(muted: boolean): void {
    if (this._comp) this._comp.mixer.setMuted(muted);
    else if (this._playlist.count > 0) {
      this._chosen.muted = muted;
      this._muted.set(muted);
    }
  }

  toggleMute(): void {
    this.setMuted(!this.isMuted());
  }

  isMuted(): boolean {
    return this._comp?.mixer.muted.get() ?? this._muted.get();
  }

  setLoop(loop: boolean): void {
    this.loop = loop;
    if (!this._listLoops()) this._comp?.setLoop(loop);
  }

  toggleLoop(): void {
    this.setLoop(!this.isLooping());
  }

  isLooping(): boolean {
    if (this._listLoops()) return this.loop;
    return this._comp?.loop.get() ?? this._loop.get();
  }

  setCaptionsVisible(visible: boolean): void {
    this.toggleAttribute("captions", visible);
  }

  toggleCaptions(): void {
    this.setCaptionsVisible(!this._captionsVisible.get());
  }

  setPlaybackRate(rate: number): void {
    if (this._comp) this._comp.setPlaybackRate(rate);
    else if (this._playlist.count > 0) {
      this._chosen.rate = rate;
      this._rate.set(rate);
    }
  }

  getPlaybackRate(): number {
    return this._comp?.playbackRate.get() ?? this._rate.get();
  }

  override requestFullscreen(options?: FullscreenOptions): Promise<void> {
    return HTMLElement.prototype.requestFullscreen.call(this, options);
  }

  exitFullscreen(): Promise<void> {
    return this.isFullscreen() ? document.exitFullscreen() : Promise.resolve();
  }

  toggleFullscreen(): void {
    if (this.isFullscreen()) void this.exitFullscreen();
    else void this.requestFullscreen();
  }

  isFullscreen(): boolean {
    // In a shadow root, `document.fullscreenElement` is the root's host.
    const root = this.getRootNode() as Document | ShadowRoot;
    return root.fullscreenElement === this;
  }

  getScale(): number {
    return this._scale.get();
  }
}

if (!customElements.get("smoove-player")) {
  customElements.define("smoove-player", SmoovePlayer);
}
