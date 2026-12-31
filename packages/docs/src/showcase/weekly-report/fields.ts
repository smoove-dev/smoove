import type { Field } from "../fields";

export const owner: Field = { kind: "text", prop: "owner", label: "Name", maxLength: 40 };

export const fields: Field[] = [
  { kind: "text", prop: "what", label: "What is counted", maxLength: 24 },
  { kind: "number", prop: "before", label: "Last week, in total", min: 0, step: 1 },
  { kind: "color", prop: "background", label: "Background" },
  { kind: "color", prop: "ink", label: "Text" },
  { kind: "color", prop: "accent", label: "Accent" },
];
