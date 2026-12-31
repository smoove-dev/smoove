import type { Field } from "../fields";

export const title: Field = { kind: "text", prop: "title", label: "Title", maxLength: 30 };

export const fields: Field[] = [
  { kind: "text", prop: "artist", label: "Artist", maxLength: 40 },
  { kind: "color", prop: "background", label: "Background" },
  { kind: "color", prop: "ink", label: "Text" },
  { kind: "color", prop: "accent", label: "Accent" },
];
