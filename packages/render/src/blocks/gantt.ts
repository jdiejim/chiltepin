/**
 * Renders a Gantt chart — period columns across the top, task rows with
 * horizontal bars told apart by kind or by category.
 *
 * Skin (`DESIGN.md`): hairline period columns, `.t-eyebrow` period heads,
 * `.t-name` task labels. A planned bar is `paper-2` with an ink outline;
 * `done` is solid ink; `active` / `current` — the work happening now, the
 * one thing the schedule is read for — takes the accent; `milestone` is a
 * dashed outline. Renders inside the diagram frame (tag GANTT) with a legend
 * strip naming the kinds, categories and bands present.
 *
 * The consulting schedule adds five marks, all from the data:
 *
 * - a `group: true` row is a workstream head (small caps, a rule above);
 * - `legend` categories give a bar its look (`cat`), the way an exhibit's
 *   cards take theirs: hue is category, dash is "planned or not agreed";
 * - `bands` shade a period range across every row (a freeze);
 * - `milestones` flag a date with a `label`-coloured line and its words;
 * - `now` is an ink line with a pill.
 *
 * Band labels, flags and the pill sit in lanes under the period heads; a
 * lane holds marks that do not overlap, so two flags never print over each
 * other. A `note` sits after its bar, or before it when the bar ends too
 * close to the right edge.
 *
 * A bar is drawn to scale (half a period is half a column, 4px at least) and
 * always inside the plot: one that starts before the first period or runs
 * past the last one stops at the edge with a cut mark, an outward chevron.
 */

import type { BlockDataMap } from 'chiltepin-core';
import { escapeHtml } from '../escape.js';
import { renderLegend, type LegendItem } from '../svg/legend.js';
import { cutTitle, ellipsize, fitText, FONT, lineCount, textWidth, type Font, type Wrapped } from '../svg/wrapText.js';
import { bl, bp } from '../paths.js';
import { diagramFrame } from './frame.js';
import { DECORATIVE } from '../svg/decorative.js';

type GanttData = BlockDataMap['gantt'];
type Task = NonNullable<GanttData['tasks']>[number];
type Category = NonNullable<GanttData['legend']>[number];
type Kind = 'planned' | 'done' | 'active' | 'milestone';

function kindOf(kind: string | undefined): Kind {
  switch ((kind ?? '').toLowerCase()) {
    case 'done':
      return 'done';
    case 'active':
    case 'current':
      return 'active';
    case 'milestone':
      return 'milestone';
    default:
      return 'planned';
  }
}

/** How one bar is painted. */
interface BarLook {
  readonly fill: string;
  readonly stroke: string;
  readonly width: number;
  readonly dash: string;
}

const KIND_LOOK: Record<Kind, BarLook> = {
  planned: { fill: 'var(--paper-2)', stroke: 'var(--ink)', width: 1, dash: '' },
  done: { fill: 'var(--ink)', stroke: 'var(--ink)', width: 1, dash: '' },
  active: { fill: 'var(--accent-tint)', stroke: 'var(--accent)', width: 1.5, dash: '' },
  milestone: { fill: 'var(--paper)', stroke: 'var(--ink)', width: 1.25, dash: '4 3' },
};

const KIND_LEGEND: Record<Kind, LegendItem> = {
  planned: { swatch: 'node-fill2', label: 'planned' },
  done: { swatch: 'fill', fill: 'var(--ink)', label: 'done' },
  active: { swatch: 'node-accent', label: 'in progress' },
  milestone: { swatch: 'node-dashed', label: 'milestone' },
};

/**
 * A category's bar, from its `style` and `hue`. The outline is the hue (it
 * clears 3:1 on the stage); a category with no hue draws in ink.
 */
function categoryLook(c: Category): BarLook {
  const hue = c.hue !== undefined ? `var(--hue-${c.hue})` : undefined;
  switch (c.style ?? 'tint') {
    case 'bar':
      return { fill: hue ?? 'var(--muted)', stroke: hue ?? 'var(--muted)', width: 1, dash: '' };
    case 'outline':
      return { fill: 'var(--paper)', stroke: hue ?? 'var(--ink)', width: 1.25, dash: '' };
    case 'dashed':
      return { fill: 'var(--paper)', stroke: hue ?? 'var(--ink)', width: 1.25, dash: '4 3' };
    case 'dark':
      // The navy emphasis fill; the ink outline keeps its edge on a dark stage.
      return { fill: 'var(--emph)', stroke: 'var(--ink)', width: 1, dash: '' };
    case 'tint':
      return { fill: c.hue !== undefined ? `var(--hue-${c.hue}-tint)` : 'var(--paper-2)', stroke: hue ?? 'var(--ink)', width: 1, dash: '' };
  }
}

function barAttrs(l: BarLook): string {
  return `fill="${l.fill}" stroke="${l.stroke}" stroke-width="${l.width}"${l.dash !== '' ? ` stroke-dasharray="${l.dash}"` : ''}`;
}

/** The band wash: a translucent ink step over the stage, under every bar. */
const BAND_FILL = 'var(--rule)';

/** One period head, cut with "…" (full text in a <title>, the cut reported) only when even two columns cannot hold it. */
function periodHead(text: string, x: number, y: number, room: number, i: number): string {
  const head = ellipsize(text, room, FONT.eyebrow, {
    path: `periods.${i}`,
    field: 'period',
    hint: 'Shorten the period name.',
  });
  return `<text x="${x}" y="${y}" class="t-eyebrow" text-anchor="middle">${cutTitle(head)}${escapeHtml(head.lines[0] ?? '')}</text>`;
}

/** The label gutter: from its base width, as wide as it takes (up to a cap) for every task label to fit in two lines. */
const LABEL_TEXT_W = 136;
const LABEL_TEXT_MAX = 280;
/** The most lines a task label takes; past them it ends in "…". */
const LABEL_LINES = 3;
/** A period column: its base width, and the widest it grows for its head (one row, then two staggered rows). */
const COL_W = 64;
const COL_ONE_ROW_MAX = 88;
const COL_TWO_ROW_MAX = 104;
/** A workstream head row, and a lane under the period heads. */
const GROUP_H = 28;
const LANE_H = 18;
/** The type of a workstream head (`.gt-group`), a bar note (`.gt-note`), a flag (`.gt-flag`), and the now pill (`.gt-now`). */
const GROUP_FONT: Font = { size: 10, weight: 650, tracking: 0.12 };
const NOTE_FONT: Font = FONT.small;
const FLAG_FONT: Font = { size: 11, weight: 650 };
const NOW_FONT: Font = { size: 8.5, mono: true, weight: 600, tracking: 0.1 };

/** A mark that sits in a lane under the period heads: a band label, a flag, the now pill. */
interface LaneMark {
  readonly x0: number;
  readonly x1: number;
  /** The x of the line the mark draws down the chart from its lane (a flag, the now pill). */
  readonly line?: number;
  /** Draws the mark with its lane's top at `top`. */
  readonly draw: (top: number) => string;
}

/**
 * Puts each mark, left to right, in the first lane where it clears every
 * mark in that lane and no line crosses it: a line runs down from its own
 * lane, so it crosses every deeper lane. Returns each mark's lane. A mark
 * that no lane can hold whole (two flags on one date, a flag on the `now`
 * line) takes the first lane where no other mark overlaps it, and a line
 * may run along its edge (the text halo keeps it readable). Two marks never
 * share a place.
 */
function assignLanes(marks: readonly LaneMark[]): number[] {
  const placed: Array<LaneMark & { readonly lane: number }> = [];
  const order = marks.map((m, i) => ({ m, i })).sort((a, b) => a.m.x0 - b.m.x0 || a.i - b.i);
  const lanes = new Array<number>(marks.length).fill(0);
  const crosses = (line: number | undefined, m: LaneMark): boolean => line !== undefined && line > m.x0 - 4 && line < m.x1 + 4;
  for (const { m, i } of order) {
    const overlaps = (k: number): boolean => placed.some((p) => p.lane === k && m.x0 < p.x1 + 8 && p.x0 < m.x1 + 8);
    const crossed = (k: number): boolean =>
      placed.some((p) => (p.lane < k && crosses(p.line, m)) || (p.lane > k && crosses(m.line, p)));
    // Lanes in use, then one new lane under them.
    const fresh = placed.reduce((a, p) => Math.max(a, p.lane + 1), 0);
    let lane = 0;
    while (lane <= fresh && (overlaps(lane) || crossed(lane))) lane++;
    if (lane > fresh) {
      lane = 0;
      while (overlaps(lane)) lane++;
    }
    placed.push({ ...m, lane });
    lanes[i] = lane;
  }
  return lanes;
}

/** Room a cut mark takes at the edge of the plot: the bar ends this far inside its usual end. */
const CUT_ROOM = 6;

/**
 * The cut mark of a bar that runs past the plot: an outward chevron between
 * the bar's end and the plot edge, in the bar's stroke (the same mark a
 * gauge and a dumbbell draw for a value past their scale).
 *
 * @param edge - The plot edge the bar runs past.
 * @param dir - 1 for the right edge, -1 for the left.
 * @param by - The bar's top.
 */
function cutMark(edge: number, dir: 1 | -1, by: number, stroke: string, words: string): string {
  const back = edge - dir * 8;
  const tip = edge - dir * 3;
  return (
    `<path class="gt-cut" d="M${back},${by + 4} L${tip},${by + 9} L${back},${by + 14}" fill="none" stroke="${stroke}" stroke-width="1.5" stroke-linejoin="round">` +
    `<title>${escapeHtml(words)}</title></path>`
  );
}

export function renderGantt(data: GanttData): string {
  const periods = data.periods ?? [];
  const tasks = data.tasks ?? [];
  const legend = data.legend ?? [];
  const P = Math.max(periods.length, 1);
  const padX = 20;
  const barH = 18;
  const isGroup = (t: Task): boolean => t.group === true;
  const bars = tasks.filter((t) => !isGroup(t));
  // Task labels: widen the gutter until every label fits on one line (up to
  // a cap), since one wrapped label makes every row taller. When the cap
  // cannot hold that, the narrowest gutter where every label fits in two
  // lines; a label that still needs more wraps to three, then ends in "…".
  const longest = (w: number): number => Math.max(1, ...bars.map((t) => lineCount(t.label, w)));
  let textW = LABEL_TEXT_W;
  while (textW < LABEL_TEXT_MAX && longest(textW) > 1) textW += 4;
  if (longest(textW) > 1) {
    textW = LABEL_TEXT_W;
    while (textW < LABEL_TEXT_MAX && longest(textW) > 2) textW += 4;
  }
  const labelW = textW + padX;
  // Period heads are eyebrow caps. A column grows to hold its head; when
  // that is not enough the heads alternate between two rows; when even two
  // columns cannot hold one it is cut, with the full text in a <title>.
  // Neighbouring heads never print over each other.
  const widest = Math.max(0, ...periods.map((t) => textWidth(t, FONT.eyebrow)));
  const oneRow = Math.ceil(widest + 6) <= COL_ONE_ROW_MAX;
  const colW = oneRow
    ? Math.max(COL_W, Math.ceil(widest + 6))
    : Math.min(COL_TWO_ROW_MAX, Math.max(COL_ONE_ROW_MAX, Math.ceil((widest + 6) / 2)));
  const staggered = !oneRow;
  const headRoom = (staggered ? colW * 2 : colW) - 6;
  const padTop = staggered ? 48 : 34;
  const padBot = 14;
  // Every task row grows uniformly when any label wraps.
  const labelLines = tasks.map((t, i) =>
    isGroup(t)
      ? undefined
      : fitText(t.label, {
          width: textW,
          font: FONT.name,
          maxLines: LABEL_LINES,
          report: { path: `tasks.${i}.label`, field: 'label', hint: 'Shorten the task `label`.' },
        }),
  );
  const maxLines = Math.max(1, ...labelLines.map((w) => w?.lines.length ?? 1));
  const rowH = 30 + (maxLines - 1) * 14;
  const xCol = (i: number): number => labelW + padX + i * colW;
  /** A position on the period axis (0 is the left edge of the first period), on the integer grid. */
  const xAt = (pos: number): number => Math.round(xCol(0) + pos * colW);
  const left = xCol(0);
  const right = xCol(P);
  const width = right + padX;

  // ── lane marks: band labels, milestone flags, the now pill ────────────────
  const bands = data.bands ?? [];
  const milestones = data.milestones ?? [];
  const now = data.now === undefined ? undefined : typeof data.now === 'number' ? { at: data.now, label: 'Today' } : data.now;
  const marks: LaneMark[] = [];
  const lineOf: Array<{ x: number; mark: number; kind: 'flag' | 'now'; path: string }> = [];
  bands.forEach((b, i) => {
    const x0 = xAt(b.start);
    const x1 = xAt(b.start + (b.span ?? 1));
    const head = ellipsize(b.label, right - left, FONT.eyebrow, { path: `bands.${i}.label`, field: 'label', hint: 'Shorten the band `label`.' });
    const w = Math.ceil(textWidth(head.lines[0] ?? '', FONT.eyebrow));
    const cx = Math.round(Math.max(left + w / 2, Math.min(right - w / 2, (x0 + x1) / 2)));
    marks.push({
      x0: cx - w / 2,
      x1: cx + w / 2,
      draw: (top) =>
        `<text x="${cx}" y="${top + 12}" class="t-eyebrow" text-anchor="middle"${bp(`bands.${i}.label`)}>${cutTitle(head)}${escapeHtml(head.lines[0] ?? '')}</text>`,
    });
  });
  milestones.forEach((m, i) => {
    const x = xAt(m.at);
    const after = right + padX - (x + 5) - 2;
    const before = x - 5 - padX;
    const full = textWidth(m.label, FLAG_FONT);
    const onRight = full <= after || after >= before;
    const text = ellipsize(m.label, onRight ? after : before, FLAG_FONT, {
      path: `milestones.${i}.label`,
      field: 'label',
      hint: 'Shorten the milestone `label`, or flag it earlier in the chart.',
    });
    const w = Math.ceil(textWidth(text.lines[0] ?? '', FLAG_FONT));
    lineOf.push({ x, mark: marks.length, kind: 'flag', path: `milestones.${i}` });
    marks.push({
      x0: onRight ? x : x - 5 - w,
      x1: onRight ? x + 5 + w : x,
      line: x,
      draw: (top) =>
        `<text x="${onRight ? x + 5 : x - 5}" y="${top + 12}" class="gt-flag"${onRight ? '' : ' text-anchor="end"'}${bp(`milestones.${i}.label`)}>` +
        `${cutTitle(text)}${escapeHtml(text.lines[0] ?? '')}</text>`,
    });
  });
  if (now !== undefined) {
    const x = xAt(now.at);
    const pill = ellipsize(now.label, right - left - 12, NOW_FONT, { path: 'now.label', field: 'label', hint: 'Shorten the `now` label.' });
    const pw = 2 * Math.ceil((textWidth(pill.lines[0] ?? '', NOW_FONT) + 12) / 2);
    const px = Math.round(Math.max(left, Math.min(right - pw, x - pw / 2)));
    lineOf.push({ x, mark: marks.length, kind: 'now', path: 'now' });
    marks.push({
      x0: px,
      x1: px + pw,
      line: x,
      draw: (top) =>
        `<g${bp('now.label')}><rect x="${px}" y="${top + 2}" width="${pw}" height="14" rx="7" fill="var(--ink)"/>` +
        `<text x="${px + pw / 2}" y="${top + 12}" class="gt-now" text-anchor="middle">${cutTitle(pill)}${escapeHtml(pill.lines[0] ?? '')}</text></g>`,
    });
  }
  const lanes = assignLanes(marks);
  const laneCount = marks.length > 0 ? Math.max(...lanes) + 1 : 0;
  const laneTop = (k: number): number => padTop + k * LANE_H;
  const rowsTop = padTop + laneCount * LANE_H + (laneCount > 0 ? 4 : 0);

  // ── rows ──────────────────────────────────────────────────────────────────
  const rowY: number[] = [];
  let y = rowsTop;
  for (const t of tasks) {
    rowY.push(y);
    y += isGroup(t) ? GROUP_H : rowH;
  }
  const bottom = y;
  const height = bottom + padBot;

  let s = `<svg viewBox="0 0 ${width} ${height}" role="img"><title>Schedule</title>`;
  // Bands sit under everything: the hairlines, the flags and every bar draw over them.
  if (bands.length > 0) {
    s += `<g${bl('bands')}>`;
    bands.forEach((b, i) => {
      const x0 = xAt(b.start);
      const x1 = xAt(b.start + (b.span ?? 1));
      s += `<rect x="${x0}" y="${padTop - 6}" width="${Math.max(1, x1 - x0)}" height="${bottom - padTop + 6}" fill="${BAND_FILL}"${bp(`bands.${i}`)}/>`;
    });
    s += `</g>`;
  }
  s += `<g${bl('periods')}>`;
  for (let i = 0; i < periods.length; i++) {
    s +=
      `<g${bp(`periods.${i}`)}>` +
      `<line x1="${xCol(i)}" y1="${padTop - 6}" x2="${xCol(i)}" y2="${height - padBot}" stroke="var(--rule)" stroke-width="1"${DECORATIVE}/>` +
      periodHead(periods[i] ?? '', xCol(i) + colW / 2, padTop - 12 - (staggered && i % 2 === 0 ? 14 : 0), headRoom, i) +
      `</g>`;
  }
  s += `</g>`;
  s += `<line x1="${xCol(P)}" y1="${padTop - 6}" x2="${xCol(P)}" y2="${height - padBot}" stroke="var(--rule)" stroke-width="1"${DECORATIVE}/>`;
  // Flag and now lines run from their lane to the last row, under the bars.
  for (const l of lineOf) {
    const top = laneTop(lanes[l.mark] ?? 0) + (l.kind === 'now' ? 16 : 2);
    const stroke = l.kind === 'now' ? 'var(--ink)' : 'var(--label)';
    s += `<line x1="${l.x}" y1="${top}" x2="${l.x}" y2="${bottom}" stroke="${stroke}" stroke-width="1.25"${bp(l.path)}/>`;
  }

  const kinds = new Set<Kind>();
  const usedCats = new Set<Category>();
  let cuts = false;
  const catOf = (name: string | undefined): Category | undefined =>
    name === undefined ? undefined : legend.find((c) => c.id?.toLowerCase() === name.toLowerCase() || c.label.toLowerCase() === name.toLowerCase());
  s += `<g${bl('tasks')}>`;
  let firstRow = true;
  for (let i = 0; i < tasks.length; i++) {
    const t = tasks[i];
    if (t === undefined) continue;
    const ty = rowY[i] ?? rowsTop;
    if (isGroup(t)) {
      const head = ellipsize(t.label.toUpperCase(), right - padX, GROUP_FONT, {
        path: `tasks.${i}.label`,
        field: 'label',
        hint: 'Shorten the workstream `label`.',
      });
      s +=
        `<g${bp(`tasks.${i}`)}>` +
        (firstRow ? '' : `<line x1="${padX}" y1="${ty}" x2="${right}" y2="${ty}" stroke="var(--rule)" stroke-width="1"${DECORATIVE}/>`) +
        `<text x="${padX}" y="${ty + 18}" class="gt-group"${bp(`tasks.${i}.label`)}>${cutTitle({ truncated: head.truncated, full: t.label })}${escapeHtml(head.truncated ? (head.lines[0] ?? '') : t.label)}</text>` +
        `</g>`;
      firstRow = false;
      continue;
    }
    firstRow = false;
    const kind = kindOf(t.kind);
    const cat = catOf(t.cat);
    const catLook = cat !== undefined ? categoryLook(cat) : undefined;
    // The accent (work happening now) wins over a category's colour but keeps its dash.
    const look = kind === 'active' ? { ...KIND_LOOK.active, dash: catLook?.dash ?? '' } : catLook ?? KIND_LOOK[kind];
    // The legend names a category only when a bar is drawn in its look.
    if (cat !== undefined && kind !== 'active') usedCats.add(cat);
    if (cat === undefined || kind === 'active') kinds.add(kind);
    // The bar runs from `start` for `span` periods, to scale (half a period
    // is half a column). The part past the first or the last period is not
    // drawn: the bar stops inside the plot and a cut mark says it goes on.
    const start = t.start ?? 0;
    const end = start + Math.max(0, t.span ?? 1);
    const cutL = start < 0;
    const cutR = end > P;
    let bx0 = cutL ? left + 4 + CUT_ROOM : xAt(Math.min(start, P)) + 4;
    let bx1 = cutR ? right - 4 - CUT_ROOM : xAt(Math.max(end, 0)) - 4;
    // Never thinner than 4px; a bar cut at the right keeps its end there.
    if (bx1 - bx0 < 4) {
      if (cutR && !cutL) bx0 = bx1 - 4;
      else bx1 = bx0 + 4;
    }
    if (cutL || cutR) cuts = true;
    const bw = bx1 - bx0;
    const by = ty + (rowH - barH) / 2;
    const fit = labelLines[i];
    const ls = fit?.lines ?? [];
    const tip = fit !== undefined ? cutTitle(fit) : '';
    const cls = kind === 'active' ? 't-name c-accent' : 't-name';
    const label =
      ls.length <= 1
        ? `<text x="${padX}" y="${ty + rowH / 2 + 4.5}" class="${cls}"${bp(`tasks.${i}.label`)}>${tip}${escapeHtml(ls[0] ?? '')}</text>`
        : `<g${bp(`tasks.${i}.label`)}>` +
          tip +
          ls
            .map(
              (ln, j) =>
                `<text x="${padX}" y="${ty + rowH / 2 + 4.5 - (ls.length - 1) * 7 + j * 14}" class="${cls}">${escapeHtml(ln)}</text>`,
            )
            .join('') +
          `</g>`;
    s +=
      `<g${bp(`tasks.${i}`)}>` +
      label +
      `<rect x="${bx0}" y="${by}" width="${bw}" height="${barH}" rx="2" ${barAttrs(look)}/>` +
      (cutL ? cutMark(left, -1, by, look.stroke, 'Starts before the first period') : '') +
      (cutR ? cutMark(right, 1, by, look.stroke, 'Runs past the last period') : '') +
      (t.note !== undefined ? barNote(t.note, i, bx0, bx1, by + barH / 2 + 4, left, right) : '') +
      `</g>`;
  }
  s += `</g>`;
  if (marks.length > 0) {
    s += `<g class="gt-lanes">${marks.map((m, k) => m.draw(laneTop(lanes[k] ?? 0))).join('')}</g>`;
  }
  s += `</svg>`;
  const items: LegendItem[] = [
    ...legend
      .filter((c) => usedCats.has(c))
      .map((c): LegendItem => {
        const l = categoryLook(c);
        return { swatch: 'node-box', fill: l.fill, stroke: l.stroke, dash: l.dash, label: c.label };
      }),
    ...(['planned', 'done', 'active', 'milestone'] as const).filter((k) => kinds.has(k)).map((k) => KIND_LEGEND[k]),
    ...[...new Set(bands.map((b) => b.label))].map((label): LegendItem => ({ swatch: 'node-box', fill: BAND_FILL, stroke: 'none', label })),
    ...(cuts ? [{ swatch: 'chip', chip: '›', label: 'runs past the chart' } satisfies LegendItem] : []),
  ];
  // A category's words are in the legend and nowhere else, so one category
  // is enough to draw the strip; a lone kind or band still needs no key.
  const legendHtml = renderLegend(items, undefined, usedCats.size > 0 ? 1 : 2);
  return diagramFrame(
    {
      tag: 'GANTT',
      ...(data.title !== undefined ? { title: data.title } : {}),
      ...(data.description !== undefined ? { desc: data.description } : {}),
      ...(legendHtml.length > 0 ? { legendHtml } : {}),
    },
    s,
  );
}

/**
 * A bar's note: after the bar when it fits before the right edge, else
 * before the bar, else cut to the wider side (the full text in a <title>).
 */
function barNote(note: string, i: number, x0: number, x1: number, baseline: number, left: number, right: number): string {
  const after = right - (x1 + 6);
  const before = x0 - 6 - left;
  const full = textWidth(note, NOTE_FONT);
  const onRight = full <= after || (full > before && after >= before);
  const text: Wrapped = ellipsize(note, onRight ? after : before, NOTE_FONT, {
    path: `tasks.${i}.note`,
    field: 'note',
    hint: 'Shorten the task `note`.',
  });
  return (
    `<text x="${onRight ? x1 + 6 : x0 - 6}" y="${baseline}" class="gt-note"${onRight ? '' : ' text-anchor="end"'}${bp(`tasks.${i}.note`)}>` +
    `${cutTitle(text)}${escapeHtml(text.lines[0] ?? '')}</text>`
  );
}
