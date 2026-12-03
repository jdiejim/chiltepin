/**
 * Exhibit lints — what an `exhibit`'s data says that its drawing hides.
 *
 * Pure analysis, no I/O: takes a {@link Document}, returns {@link Diagnostic}s
 * (always level `warn`). The schema already rejects what cannot be drawn (two
 * contents in one panel, a `cat` with no legend entry); these are the shapes
 * that draw but say nothing, or say the same thing twice:
 *
 * - `W_ORPHAN_NODE` — a legend category no card uses (the legend explains a
 *   colour that is not on the slide), an arrow panel with no panel on one
 *   side, and a bracket that joins one item.
 * - `W_EMPTY_GROUP` — a grid with more columns than panels: the empty
 *   columns squeeze every panel into a share of the stage.
 * - `W_LAYOUT_REPEAT` — an exhibit with the same composition as the exhibit
 *   before it (the same panel contents in the same order), or a composition
 *   used three times in one document. A deck that repeats one rhythm reads as
 *   one slide shown again.
 */

import type { Diagnostic, DiagnosticCode } from './diagnostics.js';
import type { Document, TypedSegment } from './types.js';
import { locateYamlPath } from './yaml.js';

type Rec = Record<string, unknown>;

function isRec(v: unknown): v is Rec {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function list(v: unknown): readonly unknown[] {
  return Array.isArray(v) ? v : [];
}

/** The panel keys that hold its one main content, in the schema's order. */
const CONTENT_KEYS = ['cards', 'rows', 'columns', 'hub', 'text', 'list', 'block', 'panels'] as const;

/** What one panel draws, as one word of the composition signature. */
function panelWord(p: Rec): string {
  if (typeof p['arrow'] === 'string') return 'arrow';
  const main = CONTENT_KEYS.find((k) => p[k] !== undefined);
  const tone = typeof p['tone'] === 'string' && p['tone'] !== 'bare' ? `/${p['tone']}` : '';
  if (main === 'cards') return `cards:${typeof p['layout'] === 'string' ? p['layout'] : 'stack'}${tone}`;
  if (main === 'block') return `block:${isRec(p['block']) ? String(p['block']['type']) : '?'}`;
  if (main === undefined) return p['chips'] !== undefined ? `chips${tone}` : `head${tone}`;
  return `${main}${tone}`;
}

/** The composition of one exhibit: its panels' contents in order. */
export function exhibitSignature(data: unknown): string {
  if (!isRec(data)) return '';
  return list(data['panels'])
    .filter(isRec)
    .map(panelWord)
    .join(' | ');
}

/** Every `cat` an exhibit's cards, cells, rows and chips name. */
function usedCats(data: Rec): Set<string> {
  const out = new Set<string>();
  const take = (v: unknown): void => {
    if (isRec(v) && typeof v['cat'] === 'string') out.add(v['cat'].toLowerCase());
    if (isRec(v)) list(v['chips']).forEach(take);
  };
  const panel = (p: unknown): void => {
    if (!isRec(p)) return;
    list(p['cards']).forEach(take);
    list(p['chips']).forEach(take);
    for (const r of list(p['rows'])) {
      take(r);
      if (isRec(r)) list(r['cells']).forEach(take);
    }
    for (const c of list(p['columns'])) if (isRec(c)) list(c['cards']).forEach(take);
    list(p['panels']).forEach(panel);
  };
  list(data['panels']).forEach(panel);
  return out;
}

class Findings {
  readonly out: Diagnostic[] = [];
  constructor(
    private readonly seg: TypedSegment,
    private readonly file: string,
  ) {}

  push(code: DiagnosticCode, path: ReadonlyArray<string | number>, message: string, hint: string, value: string): void {
    const loc = locateYamlPath(this.seg.raw, path);
    this.out.push({
      file: this.file,
      ...(loc !== undefined ? { line: this.seg.line + loc.line, column: loc.column } : { line: this.seg.line }),
      level: 'warn',
      code,
      message: `exhibit: ${message}`,
      hint,
      value,
    });
  }
}

/** The stacked items a bracket joins: cards in a stack, or matrix rows. */
function bracketItems(p: Rec): number {
  if (p['rows'] !== undefined) return list(p['rows']).length;
  return list(p['cards']).length;
}

function lintPanels(f: Findings, panels: readonly unknown[], base: ReadonlyArray<string | number>): void {
  panels.forEach((p, i) => {
    if (!isRec(p)) return;
    const path = [...base, i];
    if (typeof p['arrow'] === 'string') {
      const before = i > 0 && isRec(panels[i - 1]) && typeof (panels[i - 1] as Rec)['arrow'] !== 'string';
      const after = i < panels.length - 1 && isRec(panels[i + 1]) && typeof (panels[i + 1] as Rec)['arrow'] !== 'string';
      if (!before || !after) {
        f.push(
          'W_ORPHAN_NODE',
          [...path, 'arrow'],
          `the arrow panel at panels.${path.slice(1).join('.')} has no panel ${before ? 'after' : 'before'} it`,
          'An arrow joins the panel before it to the panel after it. Move it between two panels, or delete it.',
          String(p['arrow']),
        );
      }
    }
    if (typeof p['bracket'] === 'string' && bracketItems(p) < 2) {
      f.push(
        'W_ORPHAN_NODE',
        [...path, 'bracket'],
        `the bracket at panels.${path.slice(1).join('.')} joins one item`,
        'A bracket says "all of these feed that one". With one item, use an arrow panel, or delete `bracket`.',
        String(p['bracket']),
      );
    }
    if (Array.isArray(p['panels'])) lintPanels(f, p['panels'], [...path, 'panels']);
  });
}

/**
 * A grid wider than its panels: `cols: 3` over one panel leaves two columns
 * empty, and the one panel draws at a third of the stage. Only for a grid
 * with no placed or spanned panel, where the row is certain.
 */
function lintEmptyColumns(f: Findings, data: Rec): void {
  const cols = data['cols'];
  const panels = list(data['panels']).filter(isRec);
  if (cols === undefined || panels.length === 0) return;
  const n = typeof cols === 'number' ? cols : Array.isArray(cols) ? cols.length : 0;
  const placed = panels.some((p) => ['col', 'row', 'w', 'h'].some((k) => p[k] !== undefined));
  if (placed || panels.length >= n) return;
  f.push(
    'W_EMPTY_GROUP',
    ['cols'],
    `the grid has ${n} columns and ${panels.length} panel${panels.length === 1 ? '' : 's'}, so ${n - panels.length} column${n - panels.length === 1 ? ' stays' : 's stay'} empty`,
    'Delete `cols` (one column per panel), or widen a panel with `w`. A card grid inside one panel takes `cols` on the panel, not on the exhibit.',
    String(n),
  );
}

function lintOne(seg: TypedSegment, file: string): Diagnostic[] {
  const data = seg.data;
  if (!isRec(data)) return [];
  const f = new Findings(seg, file);
  const used = usedCats(data);
  list(data['legend']).forEach((c, i) => {
    if (!isRec(c)) return;
    const names = [c['id'], c['label']].filter((n): n is string => typeof n === 'string').map((n) => n.toLowerCase());
    if (names.some((n) => used.has(n))) return;
    const label = typeof c['label'] === 'string' ? c['label'] : String(i);
    f.push(
      'W_ORPHAN_NODE',
      ['legend', i],
      `legend entry "${label}" is used by no card`,
      'The legend explains the colours on the slide. Give a card `cat: ' + (typeof c['id'] === 'string' ? c['id'] : label) + '`, or delete the entry.',
      label,
    );
  });
  lintPanels(f, list(data['panels']), ['panels']);
  lintEmptyColumns(f, data);
  return f.out;
}

/**
 * Lints every `exhibit` in a document.
 *
 * @param doc - The parsed document.
 * @param file - The file path to use in diagnostics.
 */
export function lintExhibits(doc: Document, file: string): Diagnostic[] {
  const out: Diagnostic[] = [];
  const seen = new Map<string, { line: number; count: number }>();
  let prev: { sig: string; line: number } | undefined;
  for (const seg of doc.segments) {
    if (seg.kind !== 'exhibit') continue;
    out.push(...lintOne(seg, file));
    const sig = exhibitSignature(seg.data);
    if (sig === '') continue;
    const hint =
      'Change the lens: a matrix (`rows`), phase `columns`, a `hub`, a `chain` of steps, or a chart in a panel. `reference/layouts.md` maps each pattern to its question.';
    const entry = seen.get(sig);
    const count = (entry?.count ?? 0) + 1;
    seen.set(sig, { line: entry?.line ?? seg.line, count });
    if (prev !== undefined && prev.sig === sig) {
      out.push({
        file,
        line: seg.line,
        level: 'warn',
        code: 'W_LAYOUT_REPEAT',
        message: `exhibit: same composition as the exhibit at line ${prev.line} (${sig})`,
        hint: `Two slides in a row with one rhythm read as one slide shown again. ${hint}`,
        value: sig,
      });
    } else if (count === 3) {
      out.push({
        file,
        line: seg.line,
        level: 'warn',
        code: 'W_LAYOUT_REPEAT',
        message: `exhibit: third exhibit with the composition first used at line ${entry?.line ?? seg.line} (${sig})`,
        hint,
        value: sig,
      });
    }
    prev = { sig, line: seg.line };
  }
  return out;
}
