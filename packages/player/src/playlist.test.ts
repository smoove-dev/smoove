import type { Composition } from "@smoove/core";
import { beforeEach, describe, expect, it } from "vitest";
import { Playlist, type PlaylistHost, type PlaylistSource } from "./playlist.js";

/** What the list needs of a composition, with a load the test ends itself. */
class FakeComp {
  destroyed = false;
  private _waiters: Array<() => void> = [];
  private _loading: boolean;

  constructor(
    readonly name: string,
    { slow = false } = {},
  ) {
    this._loading = slow;
  }
  setContainer(): void {}
  refresh(): void {}
  destroy(): void {
    this.destroyed = true;
    this.finishLoading();
  }
  whenReady(): Promise<void> {
    if (!this._loading) return Promise.resolve();
    return new Promise((resolve) => this._waiters.push(resolve));
  }
  finishLoading(): void {
    this._loading = false;
    for (const resolve of this._waiters.splice(0)) resolve();
  }
}

type Box = { comp: FakeComp };

const asComp = (comp: FakeComp): Composition => comp as unknown as Composition;
const nameOf = (comp: Composition): string => (comp as unknown as FakeComp).name;

class FakeHost implements PlaylistHost<Box> {
  loop = false;
  prepareAhead = 1;
  initialFrame = 0;
  log: string[] = [];
  idle: Array<() => void> = [];

  whenIdle(run: () => void): () => void {
    this.idle.push(run);
    return () => {
      this.idle = this.idle.filter((other) => other !== run);
    };
  }
  mount(comp: Composition, frame: number): Box {
    this.log.push(`mount ${nameOf(comp)}${frame ? ` at ${frame}` : ""}`);
    return { comp: comp as unknown as FakeComp };
  }
  draw(comp: Composition): void {
    this.log.push(`draw ${nameOf(comp)}`);
  }
  rewind(comp: Composition): void {
    this.log.push(`rewind ${nameOf(comp)}`);
  }
  unmount(comp: Composition): void {
    this.log.push(`unmount ${nameOf(comp)}`);
  }
  show(comp: Composition, _box: Box, index: number, previousIndex: number): void {
    this.log.push(`show ${nameOf(comp)} ${previousIndex}>${index}`);
  }
  restart(): void {
    this.log.push("restart");
  }
  hold(): void {
    this.log.push("hold");
  }
  release(): void {
    this.log.push("release");
  }
  failed(error: unknown, index: number): void {
    this.log.push(`failed ${index}: ${(error as Error).message}`);
  }
  finished(): void {
    this.log.push("finished");
  }

  /** The log since the last call, without the steps of preparing. */
  take(all = false): string[] {
    const log = this.log.splice(0);
    return all ? log : log.filter((line) => !/^(mount|draw|unmount|rewind)/.test(line));
  }
}

let host: FakeHost;
let list: Playlist<Box>;
/** Every composition a factory made, by name. */
let made: Record<string, FakeComp[]>;

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));
/** Let idle work and everything after it run. */
async function idle(): Promise<void> {
  await settle();
  while (host.idle.length > 0) {
    for (const run of host.idle.splice(0)) run();
    await settle();
  }
}

function factory(name: string, options?: { slow?: boolean }): () => Composition {
  return () => {
    const comp = new FakeComp(name, options);
    made[name] = [...(made[name] ?? []), comp];
    return asComp(comp);
  };
}
const broken = (message: string) => (): Composition => {
  throw new Error(message);
};
const last = (name: string): FakeComp => made[name]?.at(-1) as FakeComp;

async function play(...sources: PlaylistSource[]): Promise<void> {
  list.set(sources);
  list.start();
  await idle();
}

beforeEach(() => {
  host = new FakeHost();
  list = new Playlist<Box>(host);
  made = {};
});

describe("moving through a list", () => {
  it("shows the first one, then prepares the next", async () => {
    await play(factory("a"), factory("b"), factory("c"));
    expect(host.take(true)).toEqual([
      "hold",
      "mount a",
      "draw a",
      "show a -1>0",
      "mount b",
      "draw b",
    ]);
    expect(list.index).toBe(0);
    expect(made.c).toBeUndefined();
  });

  it("switches at once to one that is ready", async () => {
    await play(factory("a"), factory("b"));
    host.take();
    list.step(1);
    expect(host.take()).toEqual(["show b 0>1"]);
  });

  it("holds the current one until a slow one is ready", async () => {
    await play(factory("a"), factory("b", { slow: true }));
    host.take();
    list.step(1);
    await idle();
    expect(host.take()).toEqual(["hold"]);
    expect(list.index).toBe(0);
    last("b").finishLoading();
    await settle();
    expect(host.take()).toEqual(["show b 0>1"]);
  });

  it("adds up quick presses, and never shows the one in between", async () => {
    await play(factory("a"), factory("b", { slow: true }), factory("c"));
    host.take();
    list.step(1);
    list.step(1);
    await idle();
    expect(host.take()).toEqual(["hold", "hold", "show c 0>2"]);
    expect(last("b").destroyed).toBe(true);
  });

  it("stops at the ends, and wraps around with loop", async () => {
    await play(factory("a"), factory("b"), factory("c"));
    host.take();
    list.step(-1);
    await idle();
    expect(host.take()).toEqual([]);
    host.loop = true;
    list.step(-1);
    await idle();
    expect(host.take()).toEqual(["hold", "show c 0>2"]);
    list.step(1);
    await idle();
    expect(host.take()).toEqual(["show a 2>0"]);
  });

  it("starts the current one again", async () => {
    await play(factory("a"), factory("b"));
    host.take();
    list.goTo(0);
    expect(host.take()).toEqual(["restart"]);
  });

  it("goes back to the current one when a switch still waits", async () => {
    await play(factory("a"), factory("b", { slow: true }));
    list.step(1);
    host.take();
    list.goTo(0);
    last("b").finishLoading();
    await idle();
    expect(host.take()).toEqual(["restart"]);
  });

  it("applies the initial frame only to the first one", async () => {
    host.initialFrame = 12;
    await play(factory("a"), factory("b"));
    expect(host.take(true).filter((line) => line.startsWith("mount"))).toEqual([
      "mount a at 12",
      "mount b",
    ]);
  });

  it("prepares nothing ahead when told not to", async () => {
    host.prepareAhead = 0;
    await play(factory("a"), factory("b"));
    expect(made.b).toBeUndefined();
    list.step(1);
    await idle();
    expect(list.index).toBe(1);
  });

  it("prepares the first one while the last one of a loop is on screen", async () => {
    host.loop = true;
    await play(factory("a"), factory("b"), factory("c"));
    list.step(1);
    await idle();
    expect(made.a).toHaveLength(1);
    list.step(1);
    await idle();
    expect(made.a).toHaveLength(2);
    expect(last("a").destroyed).toBe(false);
  });
});

describe("moving on by itself", () => {
  it("goes to the next one, and says when there is none", async () => {
    await play(factory("a"), factory("b"));
    host.take();
    list.advance();
    expect(host.take()).toEqual(["show b 0>1"]);
    list.advance();
    expect(host.take()).toEqual(["finished"]);
  });

  it("skips one that fails", async () => {
    await play(factory("a"), broken("no b"), factory("c"));
    expect(host.take()).toEqual(["hold", "show a -1>0", "failed 1: no b"]);
    list.advance();
    await idle();
    expect(host.take()).toEqual(["show c 0>2"]);
  });

  it("skips one that fails while it is waited for", async () => {
    host.prepareAhead = 0;
    await play(factory("a"), broken("no b"), factory("c"));
    host.take();
    list.advance();
    await idle();
    expect(host.take()).toEqual(["hold", "failed 1: no b", "hold", "show c 0>2"]);
  });

  it("finishes when everything after it fails", async () => {
    host.prepareAhead = 0;
    await play(factory("a"), broken("no b"));
    host.take();
    list.advance();
    await idle();
    expect(host.take()).toEqual(["hold", "failed 1: no b", "finished"]);
  });

  it("starts the only one that works again in a loop", async () => {
    host.loop = true;
    await play(factory("a"), broken("no b"));
    host.take();
    list.advance();
    expect(host.take()).toEqual(["restart"]);
  });

  it("starts the current one again when it waited for one that fails", async () => {
    host.loop = true;
    host.prepareAhead = 0;
    await play(factory("a"), broken("no b"));
    host.take();
    list.advance();
    await idle();
    expect(host.take()).toEqual(["hold", "failed 1: no b", "restart"]);
  });

  it("reports a URL that isn't one", async () => {
    await play("http://", factory("b"));
    expect(host.take()[1]).toMatch(/^failed 0: /);
    expect(list.index).toBe(1);
  });

  it("starts with the first one that works", async () => {
    await play(broken("no a"), factory("b"));
    expect(host.take()).toEqual(["hold", "failed 0: no a", "hold", "show b -1>1"]);
  });

  it("gives up when nothing works, also in a loop", async () => {
    host.loop = true;
    await play(broken("no a"), broken("no b"));
    expect(host.take()).toEqual(["hold", "failed 0: no a", "hold", "failed 1: no b", "finished"]);
  });
});

describe("a press on one that failed", () => {
  it("tries it again", async () => {
    let works = false;
    const flaky = () => {
      if (!works) throw new Error("no b");
      return factory("b")();
    };
    await play(factory("a"), flaky);
    works = true;
    host.take();
    list.goTo(1);
    await idle();
    expect(host.take()).toEqual(["hold", "show b 0>1"]);
  });

  it("stays on the current one when it fails again", async () => {
    await play(factory("a"), broken("no b"), factory("c"));
    host.take();
    list.goTo(1);
    await idle();
    expect(host.take()).toEqual(["hold", "failed 1: no b", "release"]);
    expect(list.index).toBe(0);
  });
});

describe("what is released", () => {
  it("destroys what a function returned, after leaving it", async () => {
    await play(factory("a"), factory("b"), factory("c"));
    list.step(1);
    expect(last("a").destroyed).toBe(true);
    await idle();
    list.step(-1);
    await idle();
    expect(made.a).toHaveLength(2);
    expect(last("c").destroyed).toBe(true);
  });

  it("only unmounts a composition that belongs to the page", async () => {
    const mine = new FakeComp("mine");
    await play(asComp(mine), factory("b"), factory("c"));
    list.step(1);
    await idle();
    expect(host.take(true)).toContain("unmount mine");
    expect(mine.destroyed).toBe(false);
    list.step(-1);
    await idle();
    expect(list.index).toBe(0);
  });

  it("keeps what comes out of a module, and builds it once", async () => {
    let built = 0;
    const module = {
      default: () => {
        built++;
        return asComp(new FakeComp("m"));
      },
    };
    await play(() => Promise.resolve(module), factory("b"), factory("c"));
    list.goTo(2);
    await idle();
    list.goTo(0);
    await idle();
    expect(list.index).toBe(0);
    expect(built).toBe(1);
  });

  it("destroys a build that comes too late", async () => {
    let finish: (comp: Composition) => void = () => {};
    const late = () => new Promise<Composition>((resolve) => (finish = resolve));
    await play(factory("a"), late, factory("c"));
    list.goTo(2);
    await idle();
    const comp = new FakeComp("late");
    finish(asComp(comp));
    await idle();
    expect(comp.destroyed).toBe(true);
    expect(list.index).toBe(2);
  });

  it("uses the one it leaves again when that is next", async () => {
    host.loop = true;
    await play(factory("a"), factory("b"));
    host.take();
    list.advance();
    expect(host.take(true)).toEqual(["show b 0>1", "rewind a"]);
    list.advance();
    expect(host.take()).toEqual(["show a 1>0"]);
    expect(made.a).toHaveLength(1);
  });

  it("explains a function that returns a destroyed composition", async () => {
    const comp = asComp(new FakeComp("same"));
    await play(() => comp, factory("b"), factory("c"));
    list.goTo(2);
    await idle();
    host.take();
    list.goTo(0);
    await idle();
    expect(host.take()[1]).toMatch(/^failed 0: .*must build a new composition/);
  });

  it("plays the same composition twice in a row", async () => {
    const mine = new FakeComp("mine");
    await play(asComp(mine), asComp(mine));
    expect(host.take(true)).toEqual(["hold", "mount mine", "draw mine", "show mine -1>0"]);
    list.advance();
    expect(host.take(true)).toEqual(["show mine 0>1"]);
  });

  it("rewinds a composition that comes again later in the list", async () => {
    host.prepareAhead = 2;
    const mine = new FakeComp("mine");
    await play(asComp(mine), factory("b"), asComp(mine));
    host.take(true);
    list.step(1);
    expect(host.take(true)).toEqual(["show b 0>1", "rewind mine"]);
    list.step(1);
    expect(host.take()).toEqual(["show mine 1>2"]);
  });

  it("releases everything but the one on screen when the list ends", async () => {
    await play(factory("a"), factory("b"));
    const shown = list.close();
    expect(shown).toEqual({ comp: last("a"), owned: true });
    expect(last("a").destroyed).toBe(false);
    expect(last("b").destroyed).toBe(true);
    expect(list.count).toBe(0);
  });

  it("builds the current one again after everything was released", async () => {
    await play(factory("a"), factory("b"));
    list.step(1);
    await idle();
    list.releaseAll();
    expect(last("b").destroyed).toBe(true);
    host.take();
    list.start();
    await idle();
    expect(host.take()).toEqual(["hold", "show b -1>1"]);
  });
});

describe("a new list while the player is off the page", () => {
  it("goes on with the same one, wherever it is now", async () => {
    const [a, b] = [factory("a"), factory("b")];
    await play(a, b);
    list.goTo(1);
    await idle();
    list.releaseAll();
    list.set([b, a]);
    host.take();
    list.start();
    await idle();
    expect(host.take()).toEqual(["hold", "show b -1>0"]);
  });

  it("starts with the first one when the old one is gone", async () => {
    await play(factory("a"), factory("b"));
    list.goTo(1);
    await idle();
    list.releaseAll();
    list.set([factory("x"), factory("y")]);
    host.take();
    list.start();
    await idle();
    expect(host.take()).toEqual(["hold", "show x -1>0"]);
  });
});

describe("a new list while playing", () => {
  it("leaves the current one alone when it is still there", async () => {
    const [a, b, c] = [factory("a"), factory("b"), factory("c")];
    await play(a, b);
    host.take();
    list.set([c, a, b]);
    await idle();
    expect(host.take(true)).toEqual([]);
    expect(list.index).toBe(1);
  });

  it("switches to the first one when the current one is gone", async () => {
    await play(factory("a"), factory("b"));
    host.take();
    list.set([factory("x"), factory("y")]);
    expect(last("a").destroyed).toBe(false);
    expect(list.index).toBe(-1);
    await idle();
    expect(host.take()).toEqual(["hold", "show x -1>0"]);
    expect(last("a").destroyed).toBe(true);
    expect(last("b").destroyed).toBe(true);
  });

  it("keeps its place when an entry is there twice", async () => {
    const [a, b] = [factory("a"), factory("b")];
    await play(a, b, a);
    list.goTo(2);
    await idle();
    list.set([a, b, a, b]);
    expect(list.index).toBe(2);
  });

  it("keeps waiting for a target that is still there", async () => {
    const [a, b] = [factory("a"), factory("b", { slow: true })];
    await play(a, b);
    list.step(1);
    host.take();
    list.set([a, b, factory("c")]);
    last("b").finishLoading();
    await idle();
    expect(host.take()).toEqual(["show b 0>1"]);
  });

  it("goes on from the current one when the target is gone", async () => {
    const [a, b] = [factory("a"), factory("b", { slow: true })];
    await play(a, b);
    list.step(1);
    host.take();
    list.set([a, factory("c")]);
    await idle();
    expect(host.take()).toEqual(["release"]);
    list.step(1);
    expect(host.take()).toEqual(["show c 0>1"]);
  });

  it("moves on to a new target when it was moving on by itself", async () => {
    const [a, b] = [factory("a"), factory("b", { slow: true })];
    await play(a, b);
    list.advance();
    host.take();
    list.set([a, factory("c")]);
    await idle();
    expect(host.take()).toEqual(["hold", "show c 0>1"]);
  });
});
