import { useId } from "react";
import { forgetFile } from "../field-values";
import type { Showcase } from "../stage";
import { lengthFor, MOST_PHOTOS, spread } from "./plan";
import type { YearProps } from "./presets";

/** More photos, a longer video. They can be the visitor's own. */
export function YearControls({ showcase }: { showcase: Showcase }) {
  const id = useId();
  const { preset, props, own, update, pickPhotos, loading, problems } = showcase;
  if (!preset) return null;
  const { photos } = props as YearProps;
  const all = own.length > 0 ? own : (preset.props as YearProps).photos;
  const count = photos.length;
  const label = `${count} ${count === 1 ? "photo" : "photos"}`;

  return (
    <div className="showcase-feature">
      <div className="showcase-dial">
        <label htmlFor={`${id}-count`}>{label}</label>
        <output aria-live="off" htmlFor={`${id}-count`}>
          {Math.round(lengthFor(count) / 30)} seconds
        </output>
        <input
          id={`${id}-count`}
          type="range"
          min={1}
          max={all.length}
          value={count}
          aria-valuetext={label}
          onChange={(event) => update({ photos: spread(all, Number(event.target.value)) })}
        />
      </div>
      <div className="showcase-drop">
        <label htmlFor={`${id}-files`}>Use your own photos</label>
        <input
          id={`${id}-files`}
          type="file"
          accept="image/*"
          multiple
          onClick={forgetFile}
          aria-describedby={`${id}-note`}
          onChange={(event) => {
            const files = [...(event.target.files ?? [])].slice(0, MOST_PHOTOS);
            if (files.length > 0) void pickPhotos("photos", files);
          }}
        />
        <p id={`${id}-note`} aria-live="polite">
          {loading.includes("photos")
            ? "Loading"
            : (problems.photos ?? `Up to ${MOST_PHOTOS}. They stay in this browser.`)}
        </p>
      </div>
    </div>
  );
}
