import { posix } from "node:path";
import type { WarmUpInfo } from "@smoove/core";
import * as core from "@smoove/core";
import ts from "typescript";

export interface WrittenConfig {
  props: Record<string, unknown>;
  transcript?: string | ((info: WarmUpInfo<Record<string, unknown>>) => string);
  captions?: unknown;
}

/** A node that takes any call and draws nothing: these tests have no canvas. */
class Blank {
  constructor() {
    // biome-ignore lint/correctness/noConstructorReturn: every method is a no-op.
    return new Proxy(this, { get: () => () => undefined });
  }
}

/**
 * Run a `composition.ts` that `smoove new` wrote and return what it gave the
 * Composition. `files` are the JSON files it imports, by path from the project.
 */
export function runComposition(
  source: string,
  files: Record<string, unknown> = {},
  dir = "compositions/x",
): WrittenConfig {
  let config: WrittenConfig | undefined;
  class Recorder {
    props: { get(): unknown };
    constructor(given: WrittenConfig) {
      config = given;
      this.props = { get: () => given.props };
    }
    add() {}
  }
  const nodes = {
    Flex: Blank,
    Group: Blank,
    Rect: Blank,
    Sequence: Blank,
    Series: Blank,
    Text: Blank,
  };
  const load = (id: string): unknown => {
    if (id === "@smoove/core") return { ...core, ...nodes, Composition: Recorder };
    if (id.startsWith("@smoove/google-fonts/")) return { default: Blank };
    if (id === "@smoove/media") return { Video: Blank };
    if (id.endsWith(".json")) return { default: files[posix.join(dir, id)] };
    return { default: id };
  };
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  // __esModule keeps the default imports as they are.
  const require = (id: string) => ({ __esModule: true, ...(load(id) as object) });
  new Function("require", "exports", outputText)(require, {});
  if (!config) throw new Error("The composition made no Composition.");
  return config;
}

/** The transcript as the player would get it, with these props. */
export function transcriptOf(config: WrittenConfig, props = config.props): string | undefined {
  const { transcript } = config;
  return typeof transcript === "function"
    ? transcript({ props, fps: 30, durationInFrames: 90 })
    : transcript;
}
