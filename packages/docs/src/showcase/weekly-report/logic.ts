export const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export const total = (days: number[]) => days.reduce((sum, value) => sum + value, 0);
export const bestDay = (days: number[]) => days.indexOf(Math.max(...days));
export const count = (value: number) => Math.round(value).toLocaleString("en-US");

export function change(now: number, before: number): string {
  if (before <= 0) return "";
  const percent = Math.round((now / before - 1) * 100);
  if (percent === 0) return "The same as last week";
  return `${Math.abs(percent)}% ${percent > 0 ? "more" : "less"} than last week`;
}

/** What one dot stands for: 1, 2, 3, 5, 10, 15 and so on. */
export function dotValue(highest: number, mostDots: number): number {
  for (let size = 1; ; size *= 10) {
    for (const step of [1, 1.5, 2, 3, 5]) {
      const value = size * step;
      if (Number.isInteger(value) && highest / value <= mostDots) return value;
    }
  }
}
