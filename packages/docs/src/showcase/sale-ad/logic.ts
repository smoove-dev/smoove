export type Shape = "square" | "story" | "wide";
export type Currency = "USD" | "EUR" | "GBP" | "ILS";

export const SHAPES: Record<Shape, { width: number; height: number }> = {
  square: { width: 1080, height: 1080 },
  story: { width: 1080, height: 1920 },
  wide: { width: 1920, height: 1080 },
};

/** The saving as a whole percentage, or null when there is none to show. */
export function percentOff(oldPrice: number, newPrice: number): number | null {
  if (!(oldPrice > 0 && newPrice >= 0 && newPrice < oldPrice)) return null;
  const percent = Math.round((1 - newPrice / oldPrice) * 100);
  if (percent === 0) return null;
  return newPrice > 0 ? Math.min(percent, 99) : percent;
}

/** A price as a shop writes it: "$60", "$59.90". Empty for a missing one. */
export function formatPrice(value: number, currency: Currency): string {
  if (!Number.isFinite(value)) return "";
  const digits = Number.isInteger(value) ? 0 : 2;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
}

/** "2026-11-30" as "November 30". Empty for a missing date. */
export function formatEndDate(date: string): string {
  const day = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(day.getTime())) return "";
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  }).format(day);
}

/** Dark or light text, whichever stands out more on a background such as "#ffe100". */
export function readableOn(background: string): "#111111" | "#ffffff" {
  const channel = (at: number): number => {
    const value = Number.parseInt(background.slice(at, at + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
  const DARK = 0.0056; // the luminance of #111111
  const onDark = (luminance + 0.05) / (DARK + 0.05);
  const onLight = 1.05 / (luminance + 0.05);
  return onDark >= onLight ? "#111111" : "#ffffff";
}

/** Someone the shop knows, and the price they get. */
export type Shopper = {
  id: string;
  label: string;
  /** Said in the ad. Empty for the price everyone gets. */
  note: string;
  /** The extra share off, from 0 to 1. */
  extra: number;
};

export const SHOPPERS = [
  { id: "new", label: "New shopper", note: "", extra: 0 },
  { id: "member", label: "Member", note: "Member price", extra: 0.1 },
  { id: "back", label: "Left it in the cart", note: "Still yours", extra: 0.2 },
] as const satisfies Shopper[];

/** What the ad says to one shopper about one product. */
export function offerFor(
  product: { newPrice: number },
  { note, extra }: Shopper,
): { newPrice: number; note: string } {
  const newPrice = extra > 0 ? Math.round(product.newPrice * (1 - extra)) : product.newPrice;
  return { newPrice, note };
}

/** "31% off" or "Save $40". Empty when nothing is saved. */
export function savingText(ad: {
  oldPrice: number;
  newPrice: number;
  currency: Currency;
  saving: "percent" | "amount";
}): string {
  const percent = percentOff(ad.oldPrice, ad.newPrice);
  if (percent === null) return "";
  if (ad.saving === "percent") return `${percent}% off`;
  return `Save ${formatPrice(ad.oldPrice - ad.newPrice, ad.currency)}`;
}
