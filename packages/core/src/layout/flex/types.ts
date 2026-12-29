import type Konva from "konva";
import type { OriginProps } from "../origin.js";
import type { TextDirection } from "../text/types.js";

export type FlexDirection = "row" | "column" | "row-reverse" | "column-reverse";

export type Justify =
  | "flex-start"
  | "center"
  | "flex-end"
  | "space-between"
  | "space-around"
  | "space-evenly";

export type Align = "flex-start" | "center" | "flex-end" | "stretch";
export type AlignSelf = "auto" | Align;

/**
 * Whether children that don't fit go on to a new line. `"wrap-reverse"` stacks
 * the lines from the other side.
 */
export type FlexWrap = "nowrap" | "wrap" | "wrap-reverse";

export type EdgeValue =
  | number
  | [number, number]
  | [number, number, number, number]
  | { top?: number; right?: number; bottom?: number; left?: number };

export type SizeValue = number | `${number}%`;

/** What a `width`/`height` config or setter accepts. `"auto"` hands the size back to layout. */
export type SizeInput = SizeValue | "auto" | undefined;

export type FlexProps = {
  /**
   * Which side the layout starts on. `"rtl"` starts rows at the right, and swaps
   * `flex-start` and `flex-end` across a column. Edges such as `padding.left`
   * keep their side. Containers and `Text` inside inherit it unless they set
   * their own. Default: the nearest container's direction, else `"ltr"`.
   */
  direction?: TextDirection;
  flexDirection?: FlexDirection;
  justifyContent?: Justify;
  alignItems?: Align;
  /**
   * `"wrap"` starts a new line when the next child doesn't fit. A row needs to
   * get its width from somewhere (its own `width`, or the container it is in)
   * and a column its height. Default `"nowrap"`.
   */
  flexWrap?: FlexWrap;
  /** Space between children, in px, and between lines when they wrap. */
  gap?: number;
  /** Vertical space: between the lines of a row, or the children of a column. Default: `gap`. */
  rowGap?: number;
  /** Horizontal space: between the children of a row, or the lines of a column. Default: `gap`. */
  columnGap?: number;
  padding?: EdgeValue;
};

export type FlexChildProps = {
  flexGrow?: number;
  flexShrink?: number;
  flexBasis?: number;
  alignSelf?: AlignSelf;
  margin?: EdgeValue;
};

export type FlexConfig = Omit<Konva.GroupConfig, "width" | "height"> &
  FlexProps &
  FlexChildProps &
  OriginProps & {
    width?: SizeInput;
    height?: SizeInput;
  };
