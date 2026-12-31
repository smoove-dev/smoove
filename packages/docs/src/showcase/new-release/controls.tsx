import { useId } from "react";
import { forgetFile } from "../field-values";
import type { Showcase } from "../stage";

const FILES = [
  {
    kind: "audio",
    prop: "track",
    label: "Play your own track",
    note: "The first 15 seconds of it.",
  },
  { kind: "photo", prop: "cover", label: "Use your own cover", note: "A square photo fits best." },
] as const;

/** Another sound moves the picture in another way. */
export function ReleaseControls({ showcase }: { showcase: Showcase }) {
  const id = useId();
  const { preset, pickFile, loading, problems } = showcase;
  if (!preset) return null;
  return (
    <div className="showcase-feature">
      {FILES.map(({ kind, prop, label, note }) => (
        <div className="showcase-drop" key={prop}>
          <label htmlFor={`${id}-${prop}`}>{label}</label>
          <input
            id={`${id}-${prop}`}
            type="file"
            accept={kind === "audio" ? "audio/*" : "image/*"}
            aria-describedby={`${id}-${prop}-note`}
            onClick={forgetFile}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void pickFile(kind, prop, file);
            }}
          />
          <p id={`${id}-${prop}-note`} aria-live="polite">
            {loading.includes(prop) ? "Loading" : (problems[prop] ?? note)}
          </p>
        </div>
      ))}
    </div>
  );
}
