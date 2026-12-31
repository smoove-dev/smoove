import type { Field } from "../fields";

export const name: Field = { kind: "text", prop: "name", label: "Name", maxLength: 40 };

export const fields: Field[] = [
  { kind: "text", prop: "race", label: "Race", maxLength: 40 },
  { kind: "number", prop: "bib", label: "Bib number", min: 1, step: 1 },
  { kind: "number", prop: "runners", label: "Runners", min: 1, step: 1 },
  {
    kind: "select",
    prop: "route",
    label: "Course",
    options: [
      { value: "river", label: "Along the river" },
      { value: "loop", label: "A loop" },
      { value: "coast", label: "Along the coast" },
    ],
  },
  { kind: "color", prop: "background", label: "Background" },
  { kind: "color", prop: "ink", label: "Text" },
  { kind: "color", prop: "accent", label: "Accent" },
];
