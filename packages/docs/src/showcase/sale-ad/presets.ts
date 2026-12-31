import type { Preset } from "../types";
import armchair from "./assets/armchair.jpg";
import lamp from "./assets/lamp.jpg";
import sneaker from "./assets/sneaker.jpg";
import type { Currency, Shape } from "./logic";

export type SaleAdProps = {
  product: string;
  oldPrice: number;
  newPrice: number;
  currency: Currency;
  /** How the ad says what is saved: "31% off" or "Save $40". */
  saving: "percent" | "amount";
  /** Who this price is for, such as "Member price". Can be empty. */
  note: string;
  /** Such as "2026-11-30". */
  endDate: string;
  shop: string;
  /** A color such as "#ff6a1a". */
  brand: string;
  photo: string;
  /** The part of the photo that stays in view when there is less room for it. */
  focus: "top" | "center" | "bottom";
  shape: Shape;
  template: "tape" | "receipt" | "countdown";
};

// One shop and one look. What differs from ad to ad is the product.
const shop = {
  currency: "USD",
  saving: "percent",
  note: "",
  endDate: "2027-01-31",
  shop: "Halden",
  brand: "#2130ff",
  shape: "square",
  template: "tape",
} as const;

export const presets: Preset<SaleAdProps>[] = [
  {
    id: "lamp",
    label: "Arc desk lamp",
    image: lamp,
    props: {
      ...shop,
      product: "Arc desk lamp",
      oldPrice: 129,
      newPrice: 89,
      photo: lamp,
      focus: "top",
    },
  },
  {
    id: "sneaker",
    label: "Dune low sneaker",
    image: sneaker,
    props: {
      ...shop,
      product: "Dune low sneaker",
      oldPrice: 95,
      newPrice: 59.5,
      photo: sneaker,
      focus: "top",
    },
  },
  {
    id: "armchair",
    label: "Rosa velvet armchair",
    image: armchair,
    props: {
      ...shop,
      product: "Rosa velvet armchair",
      oldPrice: 480,
      newPrice: 320,
      photo: armchair,
      focus: "center",
    },
  },
];
