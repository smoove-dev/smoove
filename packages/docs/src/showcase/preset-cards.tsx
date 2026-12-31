import { useId } from "react";
import type { Showcase } from "./stage";
import type { Preset } from "./types";

/** The entries a video can be made from, with a picture of each. */
export function PresetCards({
  legend,
  showcase,
  onPick = showcase.pick,
}: {
  legend: string;
  showcase: Showcase;
  onPick?: (next: Preset<Record<string, unknown>>) => void;
}) {
  const group = useId();
  return (
    <fieldset className="showcase-presets">
      <legend>{legend}</legend>
      {showcase.presets.map((option) => (
        <label key={option.id}>
          <input
            type="radio"
            name={group}
            checked={option.id === showcase.preset?.id}
            onChange={() => onPick(option)}
          />
          {option.image ? <img src={option.image} alt="" /> : null}
          <span>{option.label}</span>
        </label>
      ))}
    </fieldset>
  );
}
