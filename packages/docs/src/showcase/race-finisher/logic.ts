import { random } from "@smoove/core";

/** 3:42:08, or 41:05 for less than an hour. */
export function formatTime(seconds: number): string {
  const whole = Math.round(seconds);
  const two = (n: number) => String(n).padStart(2, "0");
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor(whole / 60) % 60;
  return hours > 0
    ? `${hours}:${two(minutes)}:${two(whole % 60)}`
    : `${minutes}:${two(whole % 60)}`;
}

/** Minutes and seconds for one kilometer. */
export const paceOf = (seconds: number, km: number) => formatTime(seconds / km);

export type Split = {
  /** Where it ends. */
  km: number;
  /** The time for this part alone. */
  seconds: number;
  /** The time on the clock where it ends. */
  total: number;
};

const MOST_SPLITS = 9;

/** The race in parts. Nobody runs evenly, so each runner gets their own ups and downs. */
export function splitsOf(run: { name: string; km: number; seconds: number }): Split[] {
  const step = [1, 2, 3, 5, 10, 20].find((size) => run.km / size <= MOST_SPLITS) ?? 50;
  const ends: number[] = [];
  for (let km = step; km < run.km - step * 0.2; km += step) ends.push(km);
  ends.push(run.km);

  const r = random(run.name);
  const efforts = ends.map((km, i) => {
    const long = km - (ends[i - 1] ?? 0);
    return long * (r.range(0.92, 1.05) + 0.1 * (km / run.km) ** 2);
  });
  const whole = efforts.reduce((sum, effort) => sum + effort, 0);
  let total = 0;
  return ends.map((km, i) => {
    const seconds = (run.seconds * (efforts[i] ?? 0)) / whole;
    total += seconds;
    return { km, seconds, total };
  });
}

/** The race clock after a share of the distance, from 0 to 1. */
export function clockAt(splits: Split[], share: number): number {
  const goal = Math.min(1, Math.max(0, share)) * (splits.at(-1)?.km ?? 0);
  let from = { km: 0, total: 0 };
  for (const split of splits) {
    if (goal <= split.km) {
      return from.total + (split.seconds * (goal - from.km)) / (split.km - from.km);
    }
    from = split;
  }
  return from.total;
}

/** A place among all runners, from how fast most people run. */
export function placeOf(run: { km: number; seconds: number; runners: number }): number {
  const pace = run.seconds / run.km;
  const share = Math.min(1, Math.max(0, (pace - 180) / (510 - 180)));
  const behind = share * share * (3 - 2 * share);
  return Math.max(1, Math.round(run.runners * behind));
}

export function ordinal(n: number): string {
  const tens = n % 100;
  const ending = tens > 10 && tens < 14 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${n.toLocaleString("en-US")}${ending}`;
}

export type Route = "river" | "loop" | "coast";
export type Point = { x: number; y: number };

/** Corners of each route, in a box of 1 by 1. */
const CORNERS: Record<Route, [number, number][]> = {
  river: [
    [0.05, 0.78],
    [0.14, 0.6],
    [0.1, 0.4],
    [0.24, 0.26],
    [0.38, 0.36],
    [0.4, 0.58],
    [0.52, 0.72],
    [0.64, 0.6],
    [0.6, 0.36],
    [0.7, 0.18],
    [0.85, 0.22],
    [0.88, 0.42],
    [0.8, 0.58],
    [0.93, 0.74],
  ],
  loop: [
    [0.5, 0.88],
    [0.28, 0.86],
    [0.12, 0.7],
    [0.16, 0.48],
    [0.08, 0.28],
    [0.24, 0.12],
    [0.42, 0.22],
    [0.56, 0.1],
    [0.76, 0.14],
    [0.9, 0.3],
    [0.76, 0.46],
    [0.9, 0.64],
    [0.78, 0.84],
    [0.56, 0.87],
  ],
  coast: [
    [0.04, 0.2],
    [0.18, 0.14],
    [0.3, 0.28],
    [0.26, 0.48],
    [0.36, 0.62],
    [0.52, 0.52],
    [0.6, 0.32],
    [0.74, 0.3],
    [0.8, 0.5],
    [0.7, 0.7],
    [0.78, 0.86],
    [0.95, 0.84],
  ],
};

/** A smooth line through the corners, in steps of the same length. */
export function routePoints(route: Route, steps = 240): Point[] {
  const corners = CORNERS[route].map(([x, y]) => ({ x, y }));
  const at = (i: number) => corners[Math.min(corners.length - 1, Math.max(0, i))] as Point;
  const curve = (a: number, b: number, c: number, d: number, t: number) =>
    0.5 *
    (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3);
  const dense: Point[] = [];
  for (let i = 0; i < corners.length - 1; i++) {
    for (let k = 0; k < 40; k++) {
      const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
      dense.push({ x: curve(a.x, b.x, c.x, d.x, k / 40), y: curve(a.y, b.y, c.y, d.y, k / 40) });
    }
  }
  dense.push(at(corners.length - 1));

  const walked = [0];
  for (let i = 1; i < dense.length; i++) {
    const [p, q] = [dense[i - 1] as Point, dense[i] as Point];
    walked.push((walked[i - 1] ?? 0) + Math.hypot(q.x - p.x, q.y - p.y));
  }
  const length = walked.at(-1) ?? 1;
  let i = 1;
  return Array.from({ length: steps + 1 }, (_, step) => {
    const goal = (length * step) / steps;
    while (i < dense.length - 1 && (walked[i] ?? 0) < goal) i++;
    const [p, q] = [dense[i - 1] as Point, dense[i] as Point];
    const from = walked[i - 1] ?? 0;
    const t = (goal - from) / ((walked[i] ?? 1) - from || 1);
    return { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t };
  });
}

/** From 0 to almost 1, again every `every` frames. Also before the start, never below 0. */
export const ripple = (at: number, start: number, every: number) =>
  ((((at - start) % every) + every) % every) / every;
