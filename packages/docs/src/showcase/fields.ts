/** One editable prop of a video. */
export type Field =
  | { kind: "text"; prop: string; label: string; maxLength: number }
  | { kind: "color" | "date"; prop: string; label: string }
  | { kind: "number"; prop: string; label: string; min: number; step: number }
  | { kind: "select"; prop: string; label: string; options: { value: string; label: string }[] }
  | { kind: "photo" | "audio"; prop: string; label: string };
