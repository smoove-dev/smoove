import type { Field } from "../fields";

export const title: Field = { kind: "text", prop: "title", label: "Title", maxLength: 40 };

export const fields: Field[] = [
  { kind: "text", prop: "year", label: "Year", maxLength: 9 },
  { kind: "color", prop: "background", label: "Background" },
  { kind: "color", prop: "ink", label: "Text" },
  { kind: "color", prop: "accent", label: "Accent" },
];
