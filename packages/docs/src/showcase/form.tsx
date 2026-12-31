import { type ReactNode, useId, useState } from "react";
import { forgetFile, parseNumber, someUnseen } from "./field-values";
import type { Field } from "./fields";
import { PresetCards } from "./preset-cards";
import type { Showcase } from "./stage";
import type { ShowcaseVideo } from "./videos";

/** Other designs for the same data. */
function Templates({ video, showcase }: { video: ShowcaseVideo; showcase: Showcase }) {
  const group = useId();
  return (
    <fieldset className="showcase-templates" data-shape={video.slug}>
      <legend>Template</legend>
      {video.templates.map(({ id, label, image }) => (
        <label key={id}>
          <input
            type="radio"
            name={group}
            checked={showcase.props.template === id}
            onChange={() => showcase.update({ template: id })}
          />
          <img src={image} alt="" />
          <span>{label}</span>
        </label>
      ))}
    </fieldset>
  );
}

function Colors({ video, showcase }: { video: ShowcaseVideo; showcase: Showcase }) {
  const group = useId();
  const { props, update } = showcase;
  return (
    <fieldset className="showcase-colors">
      <legend>Colors</legend>
      {video.colors.map(({ label, props: colors }) => {
        const [back, front] = Object.values(colors);
        return (
          <label key={label}>
            <input
              type="radio"
              name={group}
              checked={Object.entries(colors).every(([key, value]) => props[key] === value)}
              onChange={() => update(colors)}
            />
            <span
              className="showcase-colors__dot"
              style={{ background: back, color: front ?? back }}
            />
            <span className="sr-only">{label}</span>
          </label>
        );
      })}
    </fieldset>
  );
}

/** What this video is about first, then its content and its look. */
export function ShowcaseForm({ video, showcase }: { video: ShowcaseVideo; showcase: Showcase }) {
  const { preset, props, pick, failed, loading } = showcase;
  // Counts restores, which also clear half-typed fields.
  const [round, setRound] = useState(0);
  const [editing, setEditing] = useState(false);
  if (!preset) return <div className="showcase-form" aria-hidden="true" />;

  const restore = () => {
    setRound((n) => n + 1);
    pick(preset);
  };
  const pickContent =
    video.onContent ?? ((next: typeof preset) => pick(next, { template: props.template }));
  const changed = Object.keys(preset.props).some((key) => preset.props[key] !== props[key]);

  return (
    <form className="showcase-form" onSubmit={(event) => event.preventDefault()}>
      <video.Controls showcase={showcase} />
      <PresetCards
        legend={video.contentLabel}
        showcase={showcase}
        onPick={(next) => pickContent(next, showcase)}
      />
      <Templates video={video} showcase={showcase} />
      <div className="showcase-looks">
        <Colors video={video} showcase={showcase} />
        <FieldRow key={`${preset.id} ${round}`} field={video.headline} showcase={showcase} />
      </div>

      <p className="showcase-field__status" aria-live="polite">
        {loading.length === 0 &&
        someUnseen(failed, editing ? video.fields.map(({ prop }) => prop) : [])
          ? "That didn't load, so the video still shows the last one."
          : null}
      </p>

      <details className="showcase-edit" onToggle={(event) => setEditing(event.currentTarget.open)}>
        <summary>Change everything else</summary>
        <div className="showcase-fields" key={`${preset.id} ${round}`}>
          {video.fields.map((field) => (
            <FieldRow key={field.prop} field={field} showcase={showcase} />
          ))}
        </div>
        <button
          type="button"
          className="btn btn--ghost"
          // Not `disabled`: that would drop the keyboard focus after a click.
          aria-disabled={!changed}
          onClick={restore}
        >
          Restore the original
        </button>
      </details>
    </form>
  );
}

export function FieldRow({ field, showcase }: { field: Field; showcase: Showcase }) {
  const { props, update, pickFile, problems, failed, loading } = showcase;
  const id = useId();
  const [mistake, setMistake] = useState("");
  const value = props[field.prop];
  const set = (next: unknown) => update({ [field.prop]: next });
  const isFile = field.kind === "photo" || field.kind === "audio";
  const isLoading = loading.includes(field.prop);
  const didFail = !isLoading && failed.includes(field.prop);
  const problem = mistake || problems[field.prop];

  const shared = {
    id,
    "aria-describedby": isFile ? `${id}-note ${id}-status` : `${id}-status`,
    "aria-invalid": Boolean(problem) || didFail || undefined,
  };

  let input: ReactNode;
  switch (field.kind) {
    case "text":
      input = (
        <input
          {...shared}
          type="text"
          dir="auto"
          autoComplete="off"
          maxLength={field.maxLength}
          value={String(value)}
          onChange={(event) => set(event.target.value)}
        />
      );
      break;
    case "color":
    case "date":
      input = (
        <input
          {...shared}
          type={field.kind}
          value={String(value)}
          onChange={(event) => set(event.target.value)}
        />
      );
      break;
    case "number":
      input = (
        <NumberInput
          {...shared}
          field={field}
          value={Number(value)}
          onNumber={(next) => {
            setMistake(next === null ? `Type a number, ${field.min} or more.` : "");
            if (next !== null) set(next);
          }}
        />
      );
      break;
    case "select":
      input = (
        <select {...shared} value={String(value)} onChange={(event) => set(event.target.value)}>
          {field.options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      );
      break;
    default: {
      const { kind, prop } = field;
      input = (
        <input
          {...shared}
          type="file"
          accept={kind === "photo" ? "image/*" : "audio/*"}
          onClick={forgetFile}
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void pickFile(kind, prop, file);
          }}
        />
      );
    }
  }

  return (
    <div className="showcase-field" data-kind={field.kind}>
      <label htmlFor={id}>{field.label}</label>
      {input}
      {isFile ? (
        <p className="showcase-field__note" id={`${id}-note`}>
          Your files stay in this browser.
        </p>
      ) : null}
      <div className="showcase-field__status" id={`${id}-status`} aria-live="polite">
        {isLoading ? (
          <span className="showcase-field__loading">Loading</span>
        ) : problem ? (
          <span>{problem}</span>
        ) : didFail ? (
          <span>That didn't load, so the video still shows the last one.</span>
        ) : null}
      </div>
      {didFail && !problem ? (
        <button type="button" className="showcase-field__retry" onClick={() => set(value)}>
          Try again
        </button>
      ) : null}
    </div>
  );
}

/** Keeps what was typed, also when it isn't a number yet. */
function NumberInput({
  field,
  value,
  onNumber,
  ...rest
}: {
  field: Extract<Field, { kind: "number" }>;
  value: number;
  onNumber: (value: number | null) => void;
  id: string;
  "aria-describedby": string;
}) {
  const [typed, setTyped] = useState(String(value));
  const number = parseNumber(typed, field.min);
  // The value can also change elsewhere, such as on a slider.
  const text = number === null || number === value ? typed : String(value);
  return (
    <input
      {...rest}
      type="number"
      inputMode="decimal"
      min={field.min}
      step={field.step}
      value={text}
      onChange={(event) => {
        setTyped(event.target.value);
        onNumber(parseNumber(event.target.value, field.min));
      }}
    />
  );
}
