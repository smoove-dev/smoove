import { useId } from "react";
import type { Showcase } from "../stage";
import type { Preset } from "../types";
import { formatPrice, offerFor, SHOPPERS } from "./logic";
import type { SaleAdProps } from "./presets";

/** Two versions of the ad, to see which one sells more. */
const VERSIONS = [
  { id: "A", label: "Says the percentage", look: { saving: "percent" } },
  { id: "B", label: "Says the money", look: { saving: "amount" } },
] as const;

const shopperOf = (ad: SaleAdProps) => SHOPPERS.find(({ note }) => note === ad.note) ?? SHOPPERS[0];

/** Another product for the same shopper, in the same version and look. */
export function changeProduct(next: Preset<Record<string, unknown>>, { pick, props }: Showcase) {
  const { template, saving, brand, ...ad } = props as SaleAdProps;
  const offer = offerFor(next.props as SaleAdProps, shopperOf(props as SaleAdProps));
  pick(next, { ...offer, template, saving, brand, shape: ad.shape });
}

/** One ad, whose price, reader and version change while it plays. */
export function SaleAdControls({ showcase }: { showcase: Showcase }) {
  const id = useId();
  const { preset, update } = showcase;
  const ad = showcase.props as SaleAdProps;
  const product = preset?.props as SaleAdProps | undefined;
  if (!product) return null;

  const shopper = shopperOf(ad);
  const lowest = Math.ceil(ad.oldPrice * 0.2);

  return (
    <div className="showcase-feature">
      <div className="showcase-dial">
        <label htmlFor={`${id}-price`}>Price</label>
        <output aria-live="off" htmlFor={`${id}-price`}>
          {formatPrice(ad.newPrice, ad.currency)}
        </output>
        <input
          id={`${id}-price`}
          type="range"
          min={lowest}
          max={ad.oldPrice}
          step={1}
          value={ad.newPrice}
          aria-valuetext={formatPrice(ad.newPrice, ad.currency)}
          onChange={(event) => update({ newPrice: Number(event.target.value) })}
        />
      </div>

      <fieldset className="showcase-choice">
        <legend>Who is watching</legend>
        {SHOPPERS.map((option) => (
          <label key={option.id}>
            <input
              type="radio"
              name={`${id}-shopper`}
              checked={option.id === shopper.id}
              onChange={() => update(offerFor(product, option))}
            />
            <span>{option.label}</span>
            <strong>{formatPrice(offerFor(product, option).newPrice, ad.currency)}</strong>
          </label>
        ))}
      </fieldset>

      <fieldset className="showcase-choice showcase-choice--row">
        <legend>A/B test</legend>
        {VERSIONS.map((version) => (
          <label key={version.id}>
            <input
              type="radio"
              name={`${id}-version`}
              checked={version.look.saving === ad.saving}
              onChange={() => update(version.look)}
            />
            <strong>{version.id}</strong>
            <span>{version.label}</span>
          </label>
        ))}
      </fieldset>
    </div>
  );
}
