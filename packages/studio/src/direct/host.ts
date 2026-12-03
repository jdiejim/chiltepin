/**
 * Commit routing for direct edits. A {@link DirectHost} is where a micro-edit
 * lands:
 *
 * - the CANVAS host routes each commit through `store.applyOp` as a
 *   `replaceBlockBody` (one undo step, one autosave — like any other edit);
 * - the SHEET host routes commits into the Edit Sheet's DRAFT (the document is
 *   untouched until Done), through the body-level editors below.
 *
 * The pure editors are exported separately so the routing rules are
 * unit-testable without a store. They come in two shapes over ONE write path
 * (materialize the terse item → edit → fold it back): `…InSegment` edits a
 * block inside a document source, `…InBody` edits a draft body on its own.
 */

import {
  contractTerseAt,
  deleteYamlPath,
  hasTerseGrammar,
  parseBlockBody,
  parseDocument,
  replaceBlockBody,
  setYamlPath,
  editableBodyYaml,
  type BlockType,
  type Document,
} from 'chiltepin-core';
import { useStudio } from '../state/store.js';
import { valueAt, type PathSeg } from './paths.js';

function isRecord(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

/**
 * True when a raw list item is written in TERSE form: its canonical value is
 * an object, and the raw item is a scalar (`- "a -> b: label"`) or a mapping
 * with other keys (`- a -> b: label` is the single-pair map `{ 'a -> b':
 * label }`). A mapping with the canonical keys is the object form, even when
 * a scalar inside it was coerced (`tech: 16` reads as `"16"`).
 */
function isTerseForm(rawV: unknown, canonV: unknown): boolean {
  if (!isRecord(canonV)) return false;
  if (!isRecord(rawV)) return true;
  const keys = Object.keys(canonV);
  const rawKeys = Object.keys(rawV);
  return rawKeys.length !== keys.length || rawKeys.some((k) => !keys.includes(k));
}

/**
 * Materializes the TERSE sugar item on `path` before a structured edit: a
 * message written as `- api -> pay: authorize` is a scalar / single-pair map
 * in the RAW YAML, so `setYamlPath(raw, ['messages', 1, 'summary'], …)` can't
 * land. The item is rewritten as its canonical object first — then the edit
 * applies normally. Items already in object form pass through untouched.
 *
 * Only an ITEM OF A TERSE LIST expands. For a nested terse list (a kanban
 * column's `cards`, an ERD entity's `columns`) that is the card or the column,
 * never the parent item: expanding the parent would rewrite every sibling
 * line, and nothing could fold them back.
 *
 * The write here deliberately passes NO block kind: this is the one place that
 * WANTS the expanded object form, and a kind-aware write would contract the
 * item straight back to its terse string, leaving the deep path nowhere to
 * land. The edit that follows passes the kind and re-contracts if it can.
 */
function materializeTerse(
  raw: string,
  data: unknown,
  kind: BlockType,
  path: ReadonlyArray<PathSeg>,
): { readonly raw: string; readonly expanded: ReadonlyArray<PathSeg> | null } {
  if (path.length < 2) return { raw, expanded: null };
  const parsed = parseBlockBody(raw);
  if (!parsed.ok) return { raw, expanded: null };
  for (let i = 0; i < path.length - 1; i++) {
    if (typeof path[i] !== 'number') continue;
    const prefix = path.slice(0, i + 1);
    if (!hasTerseGrammar(kind, prefix.slice(0, -1))) continue;
    const rawV = valueAt(parsed.data, prefix);
    const canonV = valueAt(data, prefix);
    if (rawV === undefined || canonV === undefined) continue;
    if (isTerseForm(rawV, canonV)) {
      // The canonical subtree is fully object-shaped below this point.
      return { raw: setYamlPath(raw, prefix, canonV), expanded: prefix };
    }
  }
  return { raw, expanded: null };
}

/** Folds every item this edit had to expand back onto its terse line. */
function refold(raw: string, kind: BlockType, expanded: ReadonlyArray<ReadonlyArray<PathSeg>>): string {
  let out = raw;
  const seen = new Set<string>();
  for (const path of expanded) {
    const key = path.join('\u0000');
    if (seen.has(key)) continue;
    seen.add(key);
    out = contractTerseAt(out, path, kind);
  }
  return out;
}

/** Where micro-editor commits land. */
export interface DirectHost {
  readonly kind: BlockType;
  /** Sets `path` to `value` in the block body. */
  commitPath(path: ReadonlyArray<PathSeg>, value: unknown): void;
  /**
   * Sets SEVERAL paths in one commit (one undo step) — compound moves like a
   * table-column reorder or a cross-column kanban drag compose here.
   */
  commitPaths(sets: ReadonlyArray<{ path: ReadonlyArray<PathSeg>; value: unknown }>): void;
  /** Deletes the node at `path` from the block body. */
  deletePath(path: ReadonlyArray<PathSeg>): void;
  /** Escape hatch: open the full editor (sheet form / YAML tab). */
  openFull(): void;
  /** Optional user feedback (toast) — e.g. "auto-layout pinned". */
  notify?(message: string): void;
}

/** One write of a batch. */
interface PathWrite {
  readonly path: ReadonlyArray<PathSeg>;
  readonly value: unknown;
}

/**
 * The shared write: `yaml` is an editable YAML body and `data` its canonical
 * (sugar-expanded) data. Terse items on the paths materialize, every write
 * lands, and each item that had to expand folds back to its terse line when
 * it still fits.
 *
 * Materialize BEFORE any write: {@link materializeTerse} compares against the
 * pre-edit data, so running it mid-batch would see earlier writes as "terse
 * drift" and clobber them back to the pre-edit values.
 */
function writePaths(yaml: string, data: unknown, kind: BlockType, sets: ReadonlyArray<PathWrite>): string {
  let raw = yaml;
  const expanded: Array<ReadonlyArray<PathSeg>> = [];
  for (const s of sets) {
    const m = materializeTerse(raw, data, kind, s.path);
    raw = m.raw;
    if (m.expanded !== null) expanded.push(m.expanded);
  }
  for (const s of sets) raw = setYamlPath(raw, s.path, s.value, kind);
  return refold(raw, kind, expanded);
}

/** The shared delete — same materialize → edit → refold order as {@link writePaths}. */
function removePath(yaml: string, data: unknown, kind: BlockType, path: ReadonlyArray<PathSeg>): string {
  const m = materializeTerse(yaml, data, kind, path);
  const edited = deleteYamlPath(m.raw, path);
  return refold(edited, kind, m.expanded === null ? [] : [m.expanded]);
}

/**
 * A block BODY as the parser reads it: the YAML a structured edit starts from
 * (a bare-text callout body becomes explicit fields) and its canonical data.
 * `data` is read from `raw` itself, so a caller that edits a draft several
 * times in one tick always edits against what the draft holds NOW.
 */
function readBody(kind: BlockType, raw: string): { readonly yaml: string; readonly data: unknown } {
  const doc = parseDocument('```' + kind + '\n' + (raw === '' ? '' : raw + '\n') + '```\n', 'body');
  const seg = doc.segments[0];
  return {
    yaml: editableBodyYaml({ kind, raw }),
    data: seg !== undefined && seg.kind !== 'markdown' ? seg.data : undefined,
  };
}

/**
 * Pure: a block BODY with `path` set. This is the write for an editor that
 * holds a draft body instead of a document (the Edit Sheet): the form and the
 * preview address canonical data, so a path into a terse item
 * (`['messages', 1, 'label']` on `- api --> app: 200 ok`) must expand the item
 * before it lands — a bare `setYamlPath` would add `label:` beside the terse
 * key and break the block.
 *
 * @param raw - The draft body (YAML, or a text-first block's bare text).
 * @param kind - The block's canonical type.
 */
export function setPathInBody(
  raw: string,
  kind: BlockType,
  path: ReadonlyArray<PathSeg>,
  value: unknown,
): string {
  const body = readBody(kind, raw);
  return writePaths(body.yaml, body.data, kind, [{ path, value }]);
}

/** Pure: a block BODY with every `sets` entry applied — one consistent edit. */
export function setPathsInBody(raw: string, kind: BlockType, sets: ReadonlyArray<PathWrite>): string {
  const body = readBody(kind, raw);
  return writePaths(body.yaml, body.data, kind, sets);
}

/** Pure: a block BODY with the node at `path` deleted. */
export function deletePathInBody(raw: string, kind: BlockType, path: ReadonlyArray<PathSeg>): string {
  const body = readBody(kind, raw);
  return removePath(body.yaml, body.data, kind, path);
}

/** Pure: new SOURCE with `path` set inside segment `index`'s YAML body. */
export function setPathInSegment(
  source: string,
  doc: Document,
  index: number,
  path: ReadonlyArray<PathSeg>,
  value: unknown,
): string {
  return setPathsInSegment(source, doc, index, [{ path, value }]);
}

/**
 * Pure: new SOURCE with every `sets` entry applied to segment `index`'s YAML
 * body — the writes compose on the same raw, then ONE body replacement (so a
 * caller's applyOp stays one undo step).
 */
export function setPathsInSegment(
  source: string,
  doc: Document,
  index: number,
  sets: ReadonlyArray<PathWrite>,
): string {
  const seg = doc.segments[index];
  if (seg === undefined || seg.kind === 'markdown') {
    throw new TypeError(`segment ${index} is not a typed block`);
  }
  // Bare-text bodies (callout/pullquote text sugar) and Mermaid bodies
  // canonicalize to explicit YAML first, so structured path edits apply
  // instead of throwing (a Mermaid fence is then rewritten to its canonical
  // tag by replaceBlockBody); terse sugar items along the path materialize
  // the same way.
  return replaceBlockBody(source, doc, index, writePaths(editableBodyYaml(seg), seg.data, seg.kind, sets));
}

/** Pure: new SOURCE with the node at `path` deleted inside segment `index`'s body. */
export function deletePathInSegment(
  source: string,
  doc: Document,
  index: number,
  path: ReadonlyArray<PathSeg>,
): string {
  const seg = doc.segments[index];
  if (seg === undefined || seg.kind === 'markdown') {
    throw new TypeError(`segment ${index} is not a typed block`);
  }
  return replaceBlockBody(source, doc, index, removePath(editableBodyYaml(seg), seg.data, seg.kind, path));
}

/** Canvas host for the block at `index`: each commit is one applyOp/undo step. */
export function canvasHost(index: number, kind: BlockType): DirectHost {
  return {
    kind,
    commitPath: (path, value) => {
      const s = useStudio.getState();
      s.applyOp((src, doc) => setPathInSegment(src, doc, index, path, value), index);
    },
    commitPaths: (sets) => {
      const s = useStudio.getState();
      s.applyOp((src, doc) => setPathsInSegment(src, doc, index, sets), index);
    },
    deletePath: (path) => {
      const s = useStudio.getState();
      s.applyOp((src, doc) => deletePathInSegment(src, doc, index, path), index);
    },
    openFull: () => useStudio.getState().openSheet(index),
    notify: (message) => useStudio.getState().toast(message),
  };
}
