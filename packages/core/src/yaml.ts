/**
 * YAML body parsing for typed blocks. YAML is a superset of JSON, so a single
 * YAML parse covers both the YAML and JSON cases described in the format spec.
 */

import {
  parseDocument,
  LineCounter,
  isCollection,
  isDocument,
  isNode,
  isScalar,
  Scalar,
  type ParseOptions,
  type DocumentOptions,
  type SchemaOptions,
} from 'yaml';

/**
 * How the author spelled the plain scalar at a data path, when YAML read it
 * as a number or a boolean: `01`, `3.10`, `1.0`, `True`. `undefined` for any
 * other value (a string, a quoted scalar, a collection, a missing path).
 *
 * YAML keeps the value and drops the spelling: `id: 01` is the number 1 and
 * `tech: 3.10` is 3.1. At a position whose schema is a string, the spelling
 * IS the value, so the normalize step asks for it here.
 */
export type ScalarSource = (path: ReadonlyArray<string | number>) => string | undefined;

/** Result of parsing a block body. */
export type YamlParseResult =
  | {
      readonly ok: true;
      readonly data: unknown;
      /** The source spelling of number and boolean scalars; absent for a non-YAML body. */
      readonly sourceAt?: ScalarSource;
    }
  | {
      readonly ok: false;
      readonly message: string;
      /** 1-based line of the parse error within the block body, if known. */
      readonly line?: number;
      /** 1-based column of the parse error within the block body, if known. */
      readonly column?: number;
    };

interface YamlError extends Error {
  readonly linePos?: ReadonlyArray<{ readonly line: number; readonly col: number }>;
}

/**
 * Parses a YAML (or JSON) block body. An empty body parses to `null` data and
 * still counts as a success — callers can treat that as an empty block.
 *
 * @param raw - The raw body text between fences.
 * @returns A successful parse with `data`, or a failure with `message` and an
 *   optional body-relative `line` / `column`.
 */
export function parseBlockBody(raw: string): YamlParseResult {
  const failure = (e: YamlError): YamlParseResult => {
    const pos = e.linePos?.[0];
    if (pos !== undefined) {
      return { ok: false, message: e.message, line: pos.line, column: pos.col };
    }
    return { ok: false, message: e.message };
  };
  try {
    // One parse gives the data and the nodes the spelling is read from.
    // (`yaml.parse` is this same call followed by `toJS`.)
    const doc = parseDocument(raw);
    const first = doc.errors[0] as YamlError | undefined;
    if (first !== undefined) return failure(first);
    return { ok: true, data: doc.toJS() as unknown, sourceAt: scalarSourceOf(doc) };
  } catch (err) {
    return failure(err as YamlError);
  }
}

/** The source text of `node` when it is a plain scalar that YAML read as a number or a boolean. */
function plainSpelling(node: unknown): string | undefined {
  if (!isScalar(node)) return undefined;
  // A quoted or block scalar is a string already; an explicit tag is the author's own typing.
  if (node.type !== undefined && node.type !== Scalar.PLAIN) return undefined;
  if (node.tag !== undefined) return undefined;
  if (typeof node.value !== 'number' && typeof node.value !== 'boolean') return undefined;
  return typeof node.source === 'string' && node.source !== '' ? node.source : undefined;
}

/**
 * A {@link ScalarSource} over a parsed YAML document or node: paths are
 * relative to that root. An edit op uses it on a list item's node, so the
 * item's canonical value at edit time equals the one the parser produced.
 *
 * @param root - A YAML `Document`, a collection node, or a scalar node.
 */
export function scalarSourceOf(root: unknown): ScalarSource {
  return (path) => {
    if (isDocument(root)) {
      return plainSpelling(path.length === 0 ? root.contents : root.getIn(path, true));
    }
    if (path.length === 0) return plainSpelling(root);
    return isCollection(root) ? plainSpelling(root.getIn(path, true)) : undefined;
  };
}

/** A resolved source position within a block body (1-based line/column). */
export interface YamlLocation {
  /** 1-based line within the block body. */
  readonly line: number;
  /** 1-based column within the block body. */
  readonly column: number;
  /** 1-based exclusive end column when the node ends on the same line. */
  readonly endColumn?: number;
}

/**
 * Resolves the source position of a value at `path` inside a YAML block body.
 *
 * Used to point a schema diagnostic at the exact offending token (e.g. the
 * `kind:` value of `messages[2]`) rather than at the block's opening fence.
 * Returns the position of the value node when the path resolves to a scalar,
 * falling back to the containing node. Returns `undefined` if the path can't be
 * resolved (e.g. the body failed to parse) — callers should degrade to the
 * block's fence line.
 *
 * @param raw - The raw block body (between fences).
 * @param path - A zod-style path, e.g. `['messages', 2, 'kind']`.
 * @returns The body-relative location, or `undefined`.
 *
 * @example
 * ```ts
 * locateYamlPath('messages:\n  - { from: A, kind: bogus }', ['messages', 0, 'kind']);
 * // → { line: 2, column: 19, endColumn: 23 }
 * ```
 */
export function locateYamlPath(
  raw: string,
  path: ReadonlyArray<string | number>,
): YamlLocation | undefined {
  let doc;
  const lineCounter = new LineCounter();
  try {
    doc = parseDocument(raw, { lineCounter });
  } catch {
    return undefined;
  }
  if (doc.errors.length > 0 && doc.contents === null) return undefined;

  const node: unknown = path.length === 0 ? doc.contents : doc.getIn(path, true);
  if (!isNode(node) || node.range === null || node.range === undefined) return undefined;

  const [start, valueEnd] = node.range;
  const startPos = lineCounter.linePos(start);
  const endPos = lineCounter.linePos(valueEnd);
  const loc: { line: number; column: number; endColumn?: number } = {
    line: startPos.line,
    column: startPos.col,
  };
  if (endPos.line === startPos.line) loc.endColumn = endPos.col;
  return loc;
}

/** A YAML tag, as far as the spelling wrapper reads it. */
interface PlainTag {
  readonly tag: string;
  readonly default?: boolean | 'key';
  readonly test?: RegExp;
  readonly resolve?: (str: string, onError: (message: string) => void, options: object) => unknown;
  readonly stringify?: (item: Scalar, ...rest: never[]) => string;
}

const NUMBER_TAGS: ReadonlySet<string> = new Set(['tag:yaml.org,2002:int', 'tag:yaml.org,2002:float']);

/**
 * Wraps the number tags of a schema so a number scalar that still holds the
 * value its source text spells is written back as that text.
 *
 * The YAML library writes a number from its value: `id: 01` goes back as
 * `id: 1`, `1e3` as `1e+3`. That was harmless while both spellings read the
 * same; now that a string field keeps `01`, an edit to another line would
 * change this id. (The library already does this for `True` / `FALSE`.)
 *
 * A scalar whose value an edit replaced no longer matches its old source, so
 * it takes the library's own spelling.
 */
function keepNumberSpelling(tags: readonly PlainTag[]): PlainTag[] {
  const resolvePlain = (source: string): unknown => {
    const tag = tags.find((t) => t.default === true && t.test?.test(source) === true);
    if (tag?.resolve === undefined) return undefined;
    try {
      const resolved = tag.resolve(source, () => undefined, {});
      return isScalar(resolved) ? resolved.value : resolved;
    } catch {
      return undefined;
    }
  };
  return tags.map((tag) => {
    const stringify = tag.stringify;
    if (!NUMBER_TAGS.has(tag.tag) || stringify === undefined) return tag;
    return {
      ...tag,
      stringify(item: Scalar, ...rest: never[]): string {
        const source = item.source;
        const plain = item.type === undefined || item.type === Scalar.PLAIN;
        if (plain && typeof source === 'string' && source !== '' && typeof item.value === 'number') {
          if (Object.is(resolvePlain(source), item.value)) return source;
        }
        return stringify(item, ...rest);
      },
    };
  });
}

/**
 * Parse options for a YAML body that an edit op writes back: a number
 * scalar the edit does not touch keeps its spelling (`01`, `1e3`, `0x1F`).
 */
export const KEEP_SPELLING: ParseOptions & DocumentOptions & SchemaOptions = {
  customTags: ((tags: readonly PlainTag[]) => keepNumberSpelling(tags)) as unknown as NonNullable<SchemaOptions['customTags']>,
};
