import { describe, expect, it } from "vitest";
import { listen } from "./ear";

/** A sound with two bands: a quiet one that peaks on frame 5, and a loud, even one. */
const sound = (frame: number) =>
  Float32Array.from([frame === 5 ? 0.02 : 0, frame >= 0 && frame < 20 ? 0.8 : 0]);

describe("listen", () => {
  it("measures every band against its own loudest moment", () => {
    const ear = listen(sound, 20);
    expect(ear(5)[0]).toBeCloseTo(1);
    expect(ear(5)[1]).toBeCloseTo(1);
  });

  it("rises at once and falls slowly", () => {
    const ear = listen(sound, 20);
    expect(ear(4)[0]).toBe(0);
    expect(ear(6)[0]).toBeLessThan(1);
    expect(ear(6)[0]).toBeGreaterThan(ear(7)[0] ?? 1);
  });

  it("gives the same for a frame whatever was asked before", () => {
    const ear = listen(sound, 20);
    ear(19);
    expect(ear(6)).toEqual(listen(sound, 20)(6));
  });

  it("is silent until the sound is loaded, and hears it then", () => {
    let loaded = false;
    const ear = listen((frame) => (loaded ? sound(frame) : new Float32Array(2)), 20);
    expect([...ear(5)]).toEqual([0, 0]);
    loaded = true;
    expect(ear(5)[0]).toBeCloseTo(1);
  });

  it("leaves out the bands that are silent in the whole track", () => {
    const ear = listen((frame) => [0, ...sound(frame), 0], 20);
    expect(ear(5)).toHaveLength(2);
    expect(ear(5)[0]).toBeCloseTo(1);
  });
});
