import type { Field } from "../fields";

export const product: Field = {
  kind: "text",
  prop: "product",
  label: "Product name",
  maxLength: 60,
};

export const fields: Field[] = [
  { kind: "number", prop: "oldPrice", label: "Old price", min: 0, step: 0.01 },
  { kind: "number", prop: "newPrice", label: "New price", min: 0, step: 0.01 },
  {
    kind: "select",
    prop: "currency",
    label: "Currency",
    options: [
      { value: "USD", label: "US dollar" },
      { value: "EUR", label: "Euro" },
      { value: "GBP", label: "British pound" },
      { value: "ILS", label: "Israeli shekel" },
    ],
  },
  { kind: "date", prop: "endDate", label: "Ends on" },
  { kind: "text", prop: "shop", label: "Shop", maxLength: 40 },
  { kind: "color", prop: "brand", label: "Brand color" },
  {
    kind: "select",
    prop: "shape",
    label: "Shape",
    options: [
      { value: "square", label: "Square" },
      { value: "story", label: "Story (tall)" },
      { value: "wide", label: "Wide" },
    ],
  },
  { kind: "photo", prop: "photo", label: "Product photo" },
  {
    kind: "select",
    prop: "saving",
    label: "Show the saving",
    options: [
      { value: "percent", label: "As a percentage" },
      { value: "amount", label: "In money" },
    ],
  },
  { kind: "text", prop: "note", label: "Who the price is for", maxLength: 24 },
  {
    kind: "select",
    prop: "focus",
    label: "Keep in view",
    options: [
      { value: "top", label: "Top of the photo" },
      { value: "center", label: "Middle of the photo" },
      { value: "bottom", label: "Bottom of the photo" },
    ],
  },
];
