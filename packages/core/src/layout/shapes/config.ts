import type { FlexChildProps, SizeInput } from "../flex/types.js";
import type { OriginProps } from "../origin.js";

/**
 * smoove wrappers for Konva's drawing primitives. Each one keeps Konva's
 * own name and config, and layers on flex participation (`flexGrow`,
 * `flexShrink`, `flexBasis`, `alignSelf`, `margin`) plus `px`/`%` `width`/
 * `height` size values — so any shape can sit inside a {@link Flex}/{@link Block}
 * and be laid out automatically.
 *
 * Positioning is origin-corrected (a `Circle` lands its bounding box at the
 * flex slot, not its center). Radius/points-based shapes report their intrinsic
 * size and are not stretched by `flexGrow`; give those an explicit size for
 * predictable results. Animation stays centralized in `Sequence.register`.
 *
 * One module per shape: importing Konva's class is a side effect no bundler can
 * drop, so a shared module would put every shape in every app.
 */

export type WithFlex<C> = Omit<C, "width" | "height"> &
  FlexChildProps &
  OriginProps & {
    width?: SizeInput;
    height?: SizeInput;
  };
