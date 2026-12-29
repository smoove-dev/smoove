import { blockPaintCases } from "./cases/block-paint.js";
import { crossAxisCases } from "./cases/cross-axis.js";
import { directionCases } from "./cases/direction.js";
import { layoutDirectionCases } from "./cases/layout-direction.js";
import { leafCases } from "./cases/leaves.js";
import { mainAxisCases } from "./cases/main-axis.js";
import { nestingCases } from "./cases/nesting.js";
import { overflowCases } from "./cases/overflow.js";
import { reflowCases } from "./cases/reflow.js";
import { sizingCases } from "./cases/sizing.js";
import { spacingCases } from "./cases/spacing.js";
import { textCases } from "./cases/text.js";
import { wrapCases } from "./cases/wrap.js";
import type { LayoutCase } from "./types.js";

export const corpus: LayoutCase[] = [
  ...mainAxisCases,
  ...crossAxisCases,
  ...sizingCases,
  ...spacingCases,
  ...wrapCases,
  ...blockPaintCases,
  ...overflowCases,
  ...nestingCases,
  ...textCases,
  ...directionCases,
  ...layoutDirectionCases,
  ...leafCases,
  ...reflowCases,
];
