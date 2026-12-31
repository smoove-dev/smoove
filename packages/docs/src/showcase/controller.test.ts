import type { Composition } from "@smoove/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ShowcaseController } from "./controller";
import type { ShowcasePlayer, SwapState } from "./types";

type Props = { name: string; photo: string };

/** The parts of a composition the controller touches. The test decides when it is ready. */
class FakeComposition {
  destroyed = 0;
  drawn = 0;
  frame = 0;
  volume = 1;
  muted = false;
  rate = 1;
  playing = false;
  ready!: () => void;
  readonly durationInFrames: { get: () => number };
  private readonly _ready = new Promise<void>((resolve) => {
    this.ready = resolve;
  });

  constructor(
    public props: Props,
    length: number,
  ) {
    this.durationInFrames = { get: () => length };
  }

  whenReady = () => this._ready;
  renderFrame = async (frame: number) => {
    this.frame = Math.min(frame, this.durationInFrames.get() - 1);
  };
  setProps = (props: Props) => {
    this.props = props;
  };
  draw = () => {
    this.drawn++;
  };
  destroy = () => {
    this.destroyed++;
  };
}

/** Starts a new composition at `initialframe`, with default settings, like the real one. */
class FakePlayer {
  playPending = false;
  playCalls = 0;
  assigned: FakeComposition[] = [];
  readonly state = { playPending: { get: () => this.playPending } };
  readonly attributes: Record<string, string> = {};
  private _comp: FakeComposition | null = null;

  get composition(): FakeComposition | null {
    return this._comp;
  }
  set composition(comp: FakeComposition | null) {
    this._comp = comp;
    this.playPending = false;
    if (!comp) return;
    this.assigned.push(comp);
    comp.frame = Number(this.attributes.initialframe ?? 0);
  }
  private get comp(): FakeComposition {
    if (!this._comp) throw new Error("no composition");
    return this._comp;
  }
  setAttribute = (name: string, value: string) => {
    this.attributes[name] = value;
  };
  setProps = vi.fn((props: Record<string, unknown>) => this.comp.setProps(props as Props));
  getCurrentFrame = () => this.comp.frame;
  isPlaying = () => this.comp.playing;
  play = () => {
    this.playCalls++;
    this.comp.playing = true;
  };
  getVolume = () => this.comp.volume;
  setVolume = (volume: number) => {
    this.comp.volume = volume;
  };
  isMuted = () => this.comp.muted;
  setMuted = (muted: boolean) => {
    this.comp.muted = muted;
  };
  getPlaybackRate = () => this.comp.rate;
  setPlaybackRate = (rate: number) => {
    this.comp.rate = rate;
  };
}

function setup(lengths: number[] = []) {
  const built: FakeComposition[] = [];
  const create = vi.fn((props: Props) => {
    const comp = new FakeComposition(props, lengths[built.length] ?? 900);
    built.push(comp);
    return comp as unknown as Composition<Props>;
  });
  const player = new FakePlayer();
  const states: SwapState[] = [];
  const onSwapped = vi.fn();
  const controller = new ShowcaseController<Props>({
    player: player as unknown as ShowcasePlayer,
    module: { presets: [], rebuildOn: ["photo"], create },
    initial: { name: "Ada", photo: "a.jpg" },
    onState: (state) => states.push(state),
    onSwapped,
  });
  controller.start();
  const at = (i: number): FakeComposition => {
    const comp = built[i];
    if (!comp) throw new Error(`composition ${i} was not built`);
    return comp;
  };
  return { at, controller, create, onSwapped, player, states };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("ShowcaseController", () => {
  it("sends a live prop to the player without building", async () => {
    const { controller, create, player } = setup();
    await controller.update({ name: "Grace" });
    expect(create).toHaveBeenCalledTimes(1);
    expect(player.setProps).toHaveBeenCalledExactlyOnceWith({ name: "Grace", photo: "a.jpg" });
    expect(controller.props).toEqual({ name: "Grace", photo: "a.jpg" });
  });

  it("builds and swaps when a rebuild prop changes", async () => {
    const { at, controller, onSwapped, player, states } = setup();
    const done = controller.update({ photo: "b.jpg" });
    expect(at(1).props.photo).toBe("b.jpg");
    expect(player.composition).toBe(at(0));
    expect(at(0).destroyed).toBe(0);
    expect(states.at(-1)).toEqual({ rebuilding: ["photo"], failed: [] });

    at(1).ready();
    await done;
    expect(player.composition).toBe(at(1));
    expect(at(0).destroyed).toBe(1);
    expect(at(1).destroyed).toBe(0);
    expect(onSwapped).toHaveBeenCalledExactlyOnceWith({ name: "Ada", photo: "b.jpg" });
    expect(states.at(-1)).toEqual({ rebuilding: [], failed: [] });
  });

  it("draws the new composition before the browser can paint", async () => {
    const { at, controller, player } = setup();
    const done = controller.update({ photo: "b.jpg" });
    let drawnWhenAssigned = -1;
    at(1).draw = () => {
      drawnWhenAssigned = player.assigned.length;
    };
    at(1).ready();
    await done;
    expect(drawnWhenAssigned).toBe(2);
  });

  it("keeps frame, playing, volume, mute and speed", async () => {
    const { at, controller, player } = setup();
    Object.assign(at(0), { frame: 90, playing: true, volume: 0.4, muted: true, rate: 1.5 });
    const done = controller.update({ photo: "b.jpg" });
    at(1).ready();
    await done;
    expect(player.composition).toBe(at(1));
    expect(at(1)).toMatchObject({ frame: 90, playing: true, volume: 0.4, muted: true, rate: 1.5 });
  });

  it("stays paused when it was paused", async () => {
    const { at, controller, player } = setup();
    const done = controller.update({ photo: "b.jpg" });
    at(1).ready();
    await done;
    expect(player.composition).toBe(at(1));
    expect(player.playCalls).toBe(0);
  });

  it("treats a pending play as playing", async () => {
    const { at, controller, player } = setup();
    player.playPending = true;
    const done = controller.update({ photo: "b.jpg" });
    at(1).ready();
    await done;
    expect(player.playCalls).toBe(1);
    expect(at(1).playing).toBe(true);
  });

  it("keeps the frame inside a shorter video", async () => {
    const { at, controller, player } = setup([900, 600]);
    at(0).frame = 700;
    const done = controller.update({ photo: "b.jpg" });
    at(1).ready();
    await done;
    expect(player.getCurrentFrame()).toBe(599);
  });

  it("uses only the latest of several rebuilds", async () => {
    const { at, controller, player } = setup();
    const all = [
      controller.update({ photo: "1.jpg" }),
      controller.update({ photo: "2.jpg" }),
      controller.update({ photo: "3.jpg" }),
    ];
    at(3).ready();
    at(1).ready();
    at(2).ready();
    await Promise.all(all);
    expect(player.assigned).toEqual([at(0), at(3)]);
    expect([at(1).destroyed, at(2).destroyed, at(3).destroyed]).toEqual([1, 1, 0]);
  });

  it("keeps live edits made during a rebuild", async () => {
    const { at, controller } = setup();
    const done = controller.update({ photo: "b.jpg" });
    await controller.update({ name: "Grace" });
    expect(at(0).props).toEqual({ name: "Grace", photo: "a.jpg" });
    at(1).ready();
    await done;
    expect(at(1).props).toEqual({ name: "Grace", photo: "b.jpg" });
  });

  it("applies a mixed change in one step", async () => {
    const { at, controller } = setup();
    const done = controller.update({ name: "Grace", photo: "b.jpg" });
    expect(at(0).props).toEqual({ name: "Ada", photo: "a.jpg" });
    at(1).ready();
    await done;
    expect(at(1).props).toEqual({ name: "Grace", photo: "b.jpg" });
  });

  it("drops a rebuild when the old value comes back", async () => {
    const { at, controller, player, states } = setup();
    const done = controller.update({ photo: "b.jpg" });
    await controller.update({ photo: "a.jpg" });
    at(1).ready();
    await done;
    expect(player.assigned).toEqual([at(0)]);
    expect(at(1).destroyed).toBe(1);
    expect(states.at(-1)).toEqual({ rebuilding: [], failed: [] });
  });

  it("keeps the old video when media never loads", async () => {
    vi.useFakeTimers();
    const { at, controller, player, states } = setup();
    const done = controller.update({ photo: "b.jpg" });
    await vi.advanceTimersByTimeAsync(9_999);
    expect(at(1).destroyed).toBe(0);
    await vi.advanceTimersByTimeAsync(1);
    await done;
    expect(player.assigned).toEqual([at(0)]);
    expect([at(0).destroyed, at(1).destroyed]).toEqual([0, 1]);
    expect(states.at(-1)).toEqual({ rebuilding: [], failed: ["photo"] });
  });

  it("can try the same value again after it failed", async () => {
    vi.useFakeTimers();
    const { at, controller, player } = setup();
    void controller.update({ photo: "b.jpg" });
    await vi.advanceTimersByTimeAsync(10_000);
    const again = controller.update({ photo: "b.jpg" });
    at(2).ready();
    await again;
    expect(player.composition).toBe(at(2));
  });

  it("keeps the old video when create throws", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const { at, controller, create, player, states } = setup();
    create.mockImplementationOnce(() => {
      throw new Error("bad photo");
    });
    await controller.update({ photo: "b.jpg" });
    expect(player.composition).toBe(at(0));
    expect(at(0).destroyed).toBe(0);
    expect(states.at(-1)).toEqual({ rebuilding: [], failed: ["photo"] });
    expect(logged).toHaveBeenCalledOnce();
    logged.mockRestore();
  });

  it("ignores a rebuild that finishes after dispose", async () => {
    const { at, controller, onSwapped, player } = setup();
    const done = controller.update({ photo: "b.jpg" });
    controller.dispose();
    at(1).ready();
    await done;
    expect(player.assigned).toEqual([at(0)]);
    expect([at(0).destroyed, at(1).destroyed]).toEqual([1, 1]);
    expect(onSwapped).not.toHaveBeenCalled();
  });
});
