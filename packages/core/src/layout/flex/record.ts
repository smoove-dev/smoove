import type Konva from "../../konva.js";
import { isKonvaImage, isKonvaText } from "../../konva.js";
import { isKMLayoutNode, type KMLayoutNode, type LayoutBox, ownDirection } from "../contract.js";
import { declaredHeight, declaredWidth, withOwnGeometry } from "../size.js";
import { fontVersion } from "../text/font-version.js";
import { imageSize, normalizeEdges } from "./engine.js";
import type { EdgeValue, FlexChildProps, FlexProps } from "./types.js";

/** A node, the box layout computed for it, and the attributes it had once placed there. */
export type PlacedNode = {
  konva: Konva.Node;
  box: LayoutBox;
  wrote?: { x?: number; y?: number; width?: number; height?: number };
};

/**
 * Skipping a layout that would come out the same.
 *
 * A root keeps every value its last layout read. Before the next one it reads
 * them again, and if all are identical it puts the boxes it computed back
 * instead of running flexily and measuring text.
 *
 * It compares values rather than listening for writes. Nearly every animated
 * frame writes something, so a global "something changed" would skip nothing,
 * and a list of attributes that don't matter would leave a stale layout for
 * each mistake in it. Reading also catches what never fires an event: an array
 * edited in place, `moveToTop()`, an `<img>` that finished loading.
 *
 * {@link readInputs} has to read what `buildChildren` in `flex.ts` reads. Change
 * them together; `layout-fuzz.test.ts` checks them against always laying out.
 */
export class LayoutRecord {
  /** How many times flexily ran for this root. See {@link layoutVersion}. */
  version = 0;
  /** What the last layout computed, or null when it can't be reused. */
  boxes: PlacedNode[] | null = null;
  width = 0;
  height = 0;

  private readonly _values: unknown[] = [];
  private _at = 0;
  private _changed = false;

  /**
   * Read the inputs with `read`, keep them, and say whether any differs from
   * last time.
   */
  update(read: (record: LayoutRecord) => void): boolean {
    this._at = 0;
    this._changed = false;
    read(this);
    if (this._values.length !== this._at) {
      this._values.length = this._at;
      this._changed = true;
    }
    return this._changed;
  }

  /** Read one value. */
  readonly note = (value: unknown): void => {
    const i = this._at++;
    if (i < this._values.length && Object.is(this._values[i], value)) return;
    this._values[i] = value;
    this._changed = true;
  };

  /** Some input can't be read, so the next layout has to run whatever the rest says. */
  noteUnknown(): void {
    this._at++;
    this._changed = true;
  }
}

const records = new WeakMap<Konva.Node, LayoutRecord>();

export function layoutRecord(root: Konva.Node): LayoutRecord {
  let record = records.get(root);
  if (!record) {
    record = new LayoutRecord();
    records.set(root, record);
  }
  return record;
}

/**
 * @internal Moves each time `root`'s layout really ran, and stands still while
 * it was skipped. Compare, don't interpret. A skipped layout still puts back
 * boxes something else wrote over, but that write is a change of its own.
 */
export function layoutVersion(root: Konva.Node): number {
  return records.get(root)?.version ?? 0;
}

/** @internal Make `root`'s next layout run even if nothing changed. */
export function forgetLayout(root: Konva.Node): void {
  const record = records.get(root);
  if (record) record.boxes = null;
}

/** Whether the engine lays `child` out: not a Block's own paint, and not hidden. */
export function takesPart(child: Konva.Node): boolean {
  return !child.attrs.__blockChrome && child.visible() !== false;
}

/** Marks the end of a child list, so moving a child up a level is a change. */
const END = Symbol("end of children");

/** Read everything `layoutRoot` depends on for `group`, given its size and direction. */
export function readInputs(
  record: LayoutRecord,
  group: Konva.Container,
  width: number | undefined,
  height: number | undefined,
  rtl: boolean,
): void {
  const { note } = record;
  note(fontVersion());
  note(width);
  note(height);
  readContainer(record, group, rtl);
}

function readContainer(record: LayoutRecord, group: Konva.Container, rtl: boolean): void {
  const { note } = record;
  const props = group.attrs as FlexProps & { borderSize?: EdgeValue };
  note(rtl);
  note(props.flexDirection);
  note(props.justifyContent);
  note(props.alignItems);
  note(props.flexWrap);
  note(props.gap);
  note(props.rowGap);
  note(props.columnGap);
  readEdges(record, props.padding);
  readEdges(record, props.borderSize);
  for (const child of group.getChildren()) {
    if (takesPart(child)) readChild(record, child, rtl);
  }
  note(END);
}

function readChild(record: LayoutRecord, child: Konva.Node, parentRtl: boolean): void {
  const { note } = record;
  const props = child.attrs as FlexChildProps;
  note(child);
  note(props.flexGrow);
  note(props.flexShrink);
  note(props.flexBasis);
  note(props.alignSelf);
  readEdges(record, props.margin);
  note(declaredWidth(child));
  note(declaredHeight(child));

  if (isKMLayoutNode(child)) {
    if (child._kmRole === "container") {
      const own = ownDirection(child);
      readContainer(record, child as unknown as Konva.Container, own ? own === "rtl" : parentRtl);
    } else if (child._kmLayoutInputs && listsOwnInputs(child)) {
      child._kmLayoutInputs(note);
    } else {
      record.noteUnknown();
    }
  } else if (isKonvaText(child)) {
    note(child.text());
    note(child.fontSize());
    note(child.fontFamily());
    note(child.fontStyle());
    note(child.fontVariant());
    note(child.lineHeight());
    note(child.letterSpacing());
    note(child.padding());
    note(child.wrap());
    note(child.ellipsis());
    note(child.attrs.height);
  } else if (isKonvaImage(child)) {
    const size = imageSize(child);
    note(size.width);
    note(size.height);
  } else {
    withOwnGeometry(child, () => {
      note(child.attrs.width);
      note(child.attrs.height);
    });
  }
}

/** By value: the same array or object may have been edited in place. */
function readEdges(record: LayoutRecord, edges: EdgeValue | undefined): void {
  if (edges === undefined || typeof edges === "number") {
    record.note(edges);
    return;
  }
  for (const edge of normalizeEdges(edges) ?? [null]) record.note(edge);
}

const MEASURES = ["_kmMeasure", "_kmMeasureNatural", "_measureForFlex"] as const;
const listsInputs = new WeakMap<object, boolean>();

/**
 * Whether `leaf`'s `_kmLayoutInputs` describes the measuring it really does. A
 * subclass that overrides only the measuring inherits a list that isn't about
 * it any more, so it doesn't.
 */
function listsOwnInputs(leaf: Konva.Node): boolean {
  if (MEASURES.some((name) => Object.hasOwn(leaf, name))) return false;
  const proto = Object.getPrototypeOf(leaf) as object;
  let known = listsInputs.get(proto);
  if (known === undefined) {
    known = false;
    for (let p: object | null = proto; p; p = Object.getPrototypeOf(p) as object | null) {
      if (Object.hasOwn(p, "_kmLayoutInputs")) {
        known = true;
        break;
      }
      const at = p;
      if (MEASURES.some((name) => Object.hasOwn(at, name))) break;
    }
    listsInputs.set(proto, known);
  }
  return known;
}

/** Put a node back in the box an earlier layout gave it. */
export function placeAgain(node: Konva.Node & KMLayoutNode, box: LayoutBox): void {
  if (node._kmPlaceAgain) node._kmPlaceAgain(box);
  else node._kmPlace(box);
}
