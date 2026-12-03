/**
 * Splits a Markdown source string into prose runs and typed fenced blocks.
 *
 * The splitter recognises fences whose info-string is a known
 * {@link BlockType} or a permanent alias of one (`BLOCK_ALIASES`). Alias
 * fences yield their CANONICAL kind, with `sourceType` recording the tag as
 * written. A ```` ```mermaid ```` fence whose first line is a supported
 * diagram keyword yields the matching kind with `sourceType: 'mermaid'` (see
 * `mermaid/`). Other fenced code blocks (e.g. ```` ```ts ````, or a Mermaid
 * grammar the dialect does not cover) fall through to prose and are rendered
 * by the Markdown pipeline.
 *
 * A plain Markdown fence is read as a whole: every line between its opening
 * and its closing marker is code, so a typed fence shown as an example inside
 * a longer fence (```` ````md ````) or a tilde fence stays prose.
 */

import { BLOCK_TYPES, BLOCK_TYPE_SET, type BlockType, type SuspectFence } from './types.js';
import { BLOCK_ALIASES, ALIAS_TYPE_SET } from './blocks/aliases.js';
import { detectDialectKind, isDialectSource } from './dialects.js';
import { own } from './own.js';
import { closest } from './suggest.js';

const OPEN_FENCE_RE = /^```([A-Za-z][\w-]*)\s*$/;
const CLOSE_FENCE_RE = /^```\s*$/;
/** A Markdown fence marker: up to three spaces, then three or more backticks or tildes. */
const MD_FENCE_RE = /^ {0,3}(`{3,}|~{3,})(.*)$/;

/**
 * A raw segment before YAML parsing.
 *
 * The free-form Markdown variant uses `kind: 'markdown'` so the discriminator
 * stays distinct from the typed `prose` block.
 */
export type RawSegment =
  | { readonly kind: 'markdown'; readonly text: string; readonly line: number }
  | {
      readonly kind: BlockType;
      /**
       * The fence tag as written when it was an alias, or `mermaid` for a
       * Mermaid-dialect body; unset for canonical fences.
       */
      readonly sourceType?: string;
      readonly raw: string;
      readonly line: number;
    };

/** All valid fence tags: canonical block types plus permanent aliases. */
const FENCE_TAGS: readonly string[] = [...BLOCK_TYPES, ...Object.keys(BLOCK_ALIASES)];

/** True when `tag` opens a typed block (canonical or alias spelling). */
function isBlockTag(tag: string): boolean {
  return BLOCK_TYPE_SET.has(tag) || ALIAS_TYPE_SET.has(tag);
}

/** One Markdown fence marker line: its character, its length, and the text after it. */
export interface FenceMarker {
  readonly char: string;
  readonly len: number;
  /** The info string, trimmed. Empty for a bare marker (the only kind that closes a fence). */
  readonly info: string;
}

/**
 * The fence marker a line holds, or `undefined`. CommonMark: at most three
 * spaces of indent, three or more backticks or tildes, and the info string of
 * a backtick fence holds no backtick (so `` ```a``` `` on one line is inline
 * code, not a fence).
 */
export function fenceMarker(line: string): FenceMarker | undefined {
  const m = MD_FENCE_RE.exec(line);
  if (m === null) return undefined;
  const run = m[1] ?? '';
  const info = (m[2] ?? '').trim();
  const char = run.charAt(0);
  if (char === '`' && info.includes('`')) return undefined;
  return { char, len: run.length, info };
}

/** True when `line` closes the fence `open`: the same character, at least as long, and nothing after it. */
export function closesFence(line: string, open: FenceMarker): boolean {
  const m = fenceMarker(line);
  return m !== undefined && m.info === '' && m.char === open.char && m.len >= open.len;
}

/** Line endings normalised to `\n`, a leading byte-order mark dropped. */
function sourceLines(md: string): string[] {
  return md.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
}

/** One fenced region of the source, by 0-based line index (both ends inclusive). */
type FenceRegion =
  | {
      readonly kind: 'typed';
      readonly start: number;
      readonly end: number;
      readonly tag: string;
      readonly dialectKind: BlockType | undefined;
      readonly raw: string;
    }
  | { readonly kind: 'plain'; readonly start: number; readonly end: number };

/**
 * Every fenced region, in source order. The one reading of the fences that
 * `splitMarkdown` and `detectSuspectFences` share, so they cannot disagree.
 *
 * - A typed fence (a block tag, an alias, or a dialect body we convert) runs
 *   to its closing ```` ``` ```` line, or to the end of the source.
 * - Any other fence is `plain`: it runs to a bare marker of the same
 *   character that is at least as long. A marker with no such closer opens
 *   nothing: the typed blocks after an unclosed marker stay blocks.
 */
function fenceRegions(lines: readonly string[]): FenceRegion[] {
  const out: FenceRegion[] = [];
  // Shortest opener, per character, that found no closer: a later and longer
  // opener cannot find one either. Keeps the scan linear on stray markers.
  const noCloser = new Map<string, number>();
  let i = 0;
  while (i < lines.length) {
    const line = lines[i] ?? '';
    const tag = OPEN_FENCE_RE.exec(line)?.[1];
    if (tag !== undefined && (isBlockTag(tag) || isDialectSource(tag))) {
      let j = i + 1;
      while (j < lines.length && !CLOSE_FENCE_RE.test(lines[j] ?? '')) j++;
      const raw = lines.slice(i + 1, j).join('\n');
      // A dialect fence is typed only when its grammar is one we convert (a
      // Mermaid `gantt` is not); anything else is a plain fence like ```ts.
      const dialectKind = isDialectSource(tag) ? detectDialectKind(tag, raw) : undefined;
      if (!isDialectSource(tag) || dialectKind !== undefined) {
        const end = Math.min(j, lines.length - 1);
        out.push({ kind: 'typed', start: i, end, tag, dialectKind, raw });
        i = end + 1;
        continue;
      }
    }
    const open = fenceMarker(line);
    if (open !== undefined && open.len < (noCloser.get(open.char) ?? Number.POSITIVE_INFINITY)) {
      let j = i + 1;
      while (j < lines.length && !closesFence(lines[j] ?? '', open)) j++;
      if (j < lines.length) {
        out.push({ kind: 'plain', start: i, end: j });
        i = j + 1;
        continue;
      }
      noCloser.set(open.char, open.len);
    }
    i++;
  }
  return out;
}

/**
 * Splits Markdown into prose and typed-block segments.
 *
 * - Line endings (`\r\n`, `\r`) are normalised to `\n` first, and a leading
 *   byte-order mark is dropped.
 * - Only fences whose tag is a canonical type or alias are extracted as typed
 *   blocks; others remain in prose. Alias fences report their canonical
 *   `kind` plus `sourceType` (the tag as written).
 * - A typed fence inside a plain Markdown fence (a longer fence, a tilde
 *   fence, a ```` ```md ```` example) is code: it stays in the prose.
 * - Each segment captures its 1-based starting line number.
 * - If an opening fence is never closed, the block extends to EOF.
 *
 * @param md - The Markdown source.
 * @returns Ordered raw segments.
 *
 * @example
 * ```ts
 * splitMarkdown('## Intro\n\n```callout\nkind: note\n```\n');
 * // → [{ kind: 'prose', ... }, { kind: 'callout', raw: 'kind: note', line: 3 }]
 * ```
 */
export function splitMarkdown(md: string): RawSegment[] {
  const lines = sourceLines(md);
  const segments: RawSegment[] = [];

  let proseBuf: string[] = [];
  let proseStart = 1;

  const flushProse = (): void => {
    if (proseBuf.length === 0) return;
    const text = proseBuf.join('\n');
    if (text.trim().length > 0) {
      segments.push({ kind: 'markdown', text, line: proseStart });
    }
    proseBuf = [];
  };
  /** Adds the lines `from` … `to` (exclusive) to the open prose run. */
  const pushProse = (from: number, to: number): void => {
    for (let k = from; k < to; k++) {
      if (proseBuf.length === 0) proseStart = k + 1;
      proseBuf.push(lines[k] ?? '');
    }
  };

  let next = 0;
  for (const region of fenceRegions(lines)) {
    if (region.kind === 'plain') continue; // code: it stays in the prose around it
    pushProse(next, region.start);
    flushProse();
    const alias = own(BLOCK_ALIASES, region.tag);
    segments.push({
      kind: region.dialectKind ?? (alias !== undefined ? alias.type : (region.tag as BlockType)),
      ...(alias !== undefined || region.dialectKind !== undefined ? { sourceType: region.tag } : {}),
      raw: region.raw,
      line: region.start + 1,
    });
    next = region.end + 1;
  }
  pushProse(next, lines.length);
  flushProse();
  return segments;
}

/**
 * Fence tags that name a code language, lower-case. A fence with one of these
 * is code by intent, never a block type written wrong: `ts` is two edits from
 * `c4`, `sql` from `slo`, and `graphql` from `graph`.
 */
const CODE_LANGUAGES: ReadonlySet<string> = new Set(
  (
    'ts tsx mts cts typescript js jsx mjs cjs javascript node json json5 jsonc jsonl ndjson ' +
    'yaml yml toml ini env dotenv conf cfg config properties editorconfig ' +
    'html htm xhtml xml xsl xslt svg css scss sass less styl stylus vue svelte astro ' +
    'sql mysql pgsql psql plsql tsql sqlite ' +
    'sh bash zsh fish ksh csh tcsh shell shellscript shellsession session console ' +
    'bat batch cmd powershell ps1 pwsh ' +
    'python py py3 ipython go golang rust rs java kotlin kt kts scala groovy gradle swift ' +
    'objc objective-c c h cpp cxx cc hpp cs csharp fsharp fs vb vbnet php ruby rb erb ' +
    'dart lua perl pl r julia matlab octave stata sas haskell hs ocaml ml elm erlang erl ' +
    'elixir ex exs clojure clj cljs lisp scheme racket nim zig crystal d v sv verilog vhdl ' +
    'asm nasm wasm wat solidity sol vyper ' +
    'graphql gql proto protobuf thrift avro openapi swagger ' +
    'md markdown mdx text txt plain plaintext none nohighlight log logs output stdout ' +
    'patch git gitignore ignore ' +
    'dockerfile docker compose makefile make cmake bazel starlark nix ' +
    'hcl terraform tf tfvars nomad rego cue jsonnet dhall helm k8s kubernetes ' +
    'nginx apache caddy http https curl rest ' +
    'regex regexp jq awk sed vim viml ' +
    'tex latex bibtex math dot graphviz puml plantuml d2 ' +
    'csv tsv ascii ansi art abnf ebnf bnf gherkin feature cucumber ' +
    'haml pug jade ejs hbs handlebars mustache liquid twig jinja jinja2 njk ' +
    'coffee coffeescript tcl pascal delphi fortran cobol ada prolog apex abap ' +
    'gcode promql logql kql cypher sparql xquery glsl hlsl wgsl qml razor cshtml bicep ' +
    'arduino haxe raku vala purescript idris wolfram asciidoc adoc rst org wiki turtle ttl'
  ).split(/\s+/),
);

/**
 * The block type `tag` most likely meant, or `undefined` when the tag reads
 * as something else (a code language, or a word too far from every type).
 *
 * The edit distance scales with the tag: a short tag is close to every short
 * type name by chance, so up to three letters it must match but for its case,
 * four or five letters allow one edit, and longer tags allow two. Two swapped
 * neighbours (`flwo`, `tabel`) count as a typo at any length from four.
 */
function suspectSuggestion(tag: string): string | undefined {
  const lower = tag.toLowerCase();
  if (CODE_LANGUAGES.has(lower)) return undefined;
  const max = lower.length <= 3 ? 0 : lower.length <= 5 ? 1 : 2;
  const [near] = closest(tag, FENCE_TAGS, max);
  if (near !== undefined) return near;
  if (lower.length < 4) return undefined;
  for (let k = 0; k + 1 < lower.length; k++) {
    const swapped = lower.slice(0, k) + lower.charAt(k + 1) + lower.charAt(k) + lower.slice(k + 2);
    if (isBlockTag(swapped)) return swapped;
  }
  return undefined;
}

/**
 * Scans for fence tags that aren't a known block type but are within edit
 * distance of one — i.e. likely typos (` ```sequnce ` for ` ```sequence `).
 * These would otherwise fall through to prose and render as an inert code
 * block, a silent authoring failure. A code-language tag (` ```ts `,
 * ` ```sql `) is never a typo. Fences are read exactly as `splitMarkdown`
 * reads them: the body of a typed block and the inside of a plain fence are
 * never inspected.
 *
 * @param md - The Markdown source.
 * @returns The suspect fences found, in document order.
 */
export function detectSuspectFences(md: string): SuspectFence[] {
  const lines = sourceLines(md);
  const out: SuspectFence[] = [];
  const check = (index: number): void => {
    const tag = OPEN_FENCE_RE.exec(lines[index] ?? '')?.[1];
    // A typed block is no typo, and a dialect fence (mermaid / dbml / prisma)
    // is never one — whichever grammar it holds.
    if (tag === undefined || isBlockTag(tag) || isDialectSource(tag)) return;
    // Suggestions come from every valid fence tag — canonical or alias.
    const suggestion = suspectSuggestion(tag);
    if (suggestion !== undefined) out.push({ line: index + 1, tag, suggestion });
  };

  let next = 0;
  for (const region of fenceRegions(lines)) {
    for (let k = next; k < region.start; k++) check(k);
    // The opening line of a plain fence carries the tag; its inside is code.
    if (region.kind === 'plain') check(region.start);
    next = region.end + 1;
  }
  for (let k = next; k < lines.length; k++) check(k);
  return out;
}
