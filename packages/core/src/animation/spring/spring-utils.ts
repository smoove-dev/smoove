// Self-contained physics spring, ported from Remotion's packages/core/src/spring.
// Analytic solution to the damped harmonic oscillator — pure & deterministic.

export type SpringConfig = {
  damping: number;
  mass: number;
  stiffness: number;
  /** Stop at the target the first time the spring gets there, and stay. */
  overshootClamping: boolean;
};

export const defaultSpringConfig: SpringConfig = {
  damping: 10,
  mass: 1,
  stiffness: 100,
  overshootClamping: false,
};

type AdvanceArgs = {
  fromValue: number;
  toValue: number;
  velocity: number;
  config: SpringConfig;
  /** Seconds since the spring was at `fromValue`. */
  t: number;
};

type AdvanceResult = { position: number; velocity: number };

export function springCalculation({
  fps,
  frame,
  config = {},
  from = 0,
  to = 1,
}: {
  fps: number;
  frame: number;
  config?: Partial<SpringConfig>;
  from?: number;
  to?: number;
}): AdvanceResult {
  const cfg: SpringConfig = { ...defaultSpringConfig, ...config };
  if (cfg.damping <= 0) {
    throw new Error(`spring: config.damping must be > 0 (got ${cfg.damping})`);
  }
  if (cfg.mass <= 0) {
    throw new Error(`spring: config.mass must be > 0 (got ${cfg.mass})`);
  }
  if (cfg.stiffness <= 0) {
    throw new Error(`spring: config.stiffness must be > 0 (got ${cfg.stiffness})`);
  }

  if (frame <= 0) return { position: from, velocity: 0 };

  // One frame never counts for more than 64 ms, however low the fps.
  const seconds = (part: number) => Math.min(part / fps, 0.064);
  const wholeFrames = Math.floor(frame);
  const t =
    frame === Number.POSITIVE_INFINITY
      ? frame
      : wholeFrames * seconds(1) + seconds(frame - wholeFrames);

  // Past its last frame a spring is at rest, and the formulas give NaN there.
  if (t === Number.POSITIVE_INFINITY || (cfg.overshootClamping && t >= firstArrival(cfg))) {
    return { position: to, velocity: 0 };
  }
  return advance({ fromValue: from, toValue: to, velocity: 0, config: cfg, t });
}

/** Seconds until a spring that starts at rest first reaches its target. */
function firstArrival({ damping: c, mass: m, stiffness: k }: SpringConfig): number {
  const omega0 = Math.sqrt(k / m);
  const zeta = c / (2 * Math.sqrt(k * m));
  // Without a bounce it only ever gets closer.
  if (zeta >= 1) return Number.POSITIVE_INFINITY;
  const omega1 = omega0 * Math.sqrt(1 - zeta * zeta);
  return (Math.PI - Math.atan2(omega1, zeta * omega0)) / omega1;
}

function advance({ fromValue, toValue, velocity, config, t }: AdvanceArgs): AdvanceResult {
  const { damping: c, mass: m, stiffness: k } = config;

  const v0 = -velocity;
  const x0 = toValue - fromValue;

  const zeta = c / (2 * Math.sqrt(k * m)); // damping ratio
  const omega0 = Math.sqrt(k / m); // undamped angular frequency
  const omega1 = omega0 * Math.sqrt(1.0 - zeta * zeta); // damped angular frequency

  if (zeta < 1) {
    // Under-damped.
    const envelope = Math.exp(-zeta * omega0 * t);
    const position =
      toValue -
      envelope *
        (((v0 + zeta * omega0 * x0) / omega1) * Math.sin(omega1 * t) + x0 * Math.cos(omega1 * t));
    const velocityResult =
      zeta *
        omega0 *
        envelope *
        ((Math.sin(omega1 * t) * (v0 + zeta * omega0 * x0)) / omega1 + x0 * Math.cos(omega1 * t)) -
      envelope *
        (Math.cos(omega1 * t) * (v0 + zeta * omega0 * x0) - omega1 * x0 * Math.sin(omega1 * t));
    return { position, velocity: velocityResult };
  }

  // Critically damped.
  const envelope = Math.exp(-omega0 * t);
  const position = toValue - envelope * (x0 + (v0 + omega0 * x0) * t);
  const velocityResult = envelope * (v0 * (t * omega0 - 1) + t * x0 * omega0 * omega0);
  return { position, velocity: velocityResult };
}
