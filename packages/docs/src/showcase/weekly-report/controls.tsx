import { useId } from "react";
import type { Showcase } from "../stage";
import { count, DAYS, total } from "./logic";
import type { ReportProps } from "./presets";

/** Every day has a slider, and the video follows while it plays. */
export function ReportControls({ showcase }: { showcase: Showcase }) {
  const id = useId();
  const { preset, update } = showcase;
  if (!preset) return null;
  const { days, what } = showcase.props as ReportProps;
  // Of the content as it came, so the scale stays put under the finger
  const most = Math.max(...(preset.props as ReportProps).days) * 1.5;
  const step = most > 600 ? 10 : 1;
  const highest = Math.ceil(most / step) * step;

  return (
    <fieldset className="showcase-week">
      <legend>
        {count(total(days))} {what}
      </legend>
      {DAYS.map((day, i) => (
        <div key={day}>
          <output aria-live="off" htmlFor={`${id}-${day}`}>
            {count(days[i] ?? 0)}
          </output>
          <input
            id={`${id}-${day}`}
            type="range"
            min={0}
            max={highest}
            step={step}
            value={days[i] ?? 0}
            onChange={(event) =>
              update({
                days: days.map((value, k) => (k === i ? Number(event.target.value) : value)),
              })
            }
          />
          <label htmlFor={`${id}-${day}`}>
            <span aria-hidden="true">{day.slice(0, 2)}</span>
            <span className="sr-only">{day}</span>
          </label>
        </div>
      ))}
    </fieldset>
  );
}
