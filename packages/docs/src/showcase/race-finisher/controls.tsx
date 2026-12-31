import { useId } from "react";
import type { Showcase } from "../stage";
import { formatTime, ordinal, paceOf, placeOf } from "./logic";
import type { RaceProps } from "./presets";

/** One number, and the clock, the splits and the place all follow. */
export function RaceControls({ showcase }: { showcase: Showcase }) {
  const id = useId();
  const { preset, update } = showcase;
  if (!preset) return null;
  const run = showcase.props as RaceProps;

  return (
    <div className="showcase-feature">
      <div className="showcase-dial">
        <label htmlFor={`${id}-time`}>Finish time</label>
        <output aria-live="off" htmlFor={`${id}-time`}>
          {formatTime(run.seconds)}
        </output>
        <input
          id={`${id}-time`}
          type="range"
          min={Math.round(run.km * 175)}
          max={Math.round(run.km * 520)}
          value={run.seconds}
          aria-valuetext={formatTime(run.seconds)}
          onChange={(event) => update({ seconds: Number(event.target.value) })}
        />
      </div>
      <dl className="showcase-facts">
        <div>
          <dt>Place</dt>
          <dd>{ordinal(placeOf(run))}</dd>
        </div>
        <div>
          <dt>Per kilometer</dt>
          <dd>{paceOf(run.seconds, run.km)}</dd>
        </div>
        <div>
          <dt>Videos for this race</dt>
          <dd>{run.runners.toLocaleString("en-US")}</dd>
        </div>
      </dl>
    </div>
  );
}
