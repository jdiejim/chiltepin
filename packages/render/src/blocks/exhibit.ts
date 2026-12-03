/**
 * Renders an `exhibit` — the body of one composed slide: panels on a CSS
 * grid, each holding one primitive, with the furniture around them (a status
 * tag, a takeaway bar, a legend, a source line).
 *
 * HTML, not SVG: cards hold wrapped text, and HTML reflows it. Under a narrow
 * container (a phone, a gallery cell) the grid becomes one column — panels
 * stack, arrows turn downward, chains and matrices stack — so nothing shrinks
 * to unreadable type (`css.ts` › exhibit, a container query).
 *
 * Connectors are pure CSS, so the page stays static and deterministic:
 *
 * - an `arrow` panel is a circled arrow in its own (`auto`) grid track;
 * - `bracket` draws a rail on one side of a stack: a tick into each item,
 *   the rail from the first item's centre to the last one's, and a stem
 *   across the grid gap to the neighbour panel. A `hub` beside a bracket
 *   draws the spoke from its panel edge to the circle;
 * - `layout: chain` puts an arrow between cards, and each card's `output`
 *   goes in an aligned second row.
 *
 * Colour follows the skin's two channels (`DESIGN.md`): a card's hue comes
 * only from its `cat`, a category declared once in `legend` (so the legend
 * explains every colour on the board); the accent goes to `tone: focus`, the
 * one card the author marks.
 */

import type { BlockDataMap } from 'chiltepin-core';
import { exhibitColumnCount } from 'chiltepin-core';
import { escapeHtml } from '../escape.js';
import { gated, isBlockType } from '../gate.js';
import { renderInlineMd } from '../markdown.js';
import { bl, bp } from '../paths.js';
// Same-package cycle, as in `gallery.ts`: the registry imports this renderer,
// and a nested block reads the registry only at call time.
import { htmlRenderers } from '../registry.js';
import { iconSvg } from '../svg/icons.js';

type ExhibitData = BlockDataMap['exhibit'];
type Panel = ExhibitData['panels'][number];
type InnerPanel = NonNullable<Panel['panels']>[number];
type AnyPanel = Panel | InnerPanel;
type Card = NonNullable<AnyPanel['cards']>[number];
type Chip = NonNullable<AnyPanel['chips']>[number];
type Row = NonNullable<AnyPanel['rows']>[number];
type Column = NonNullable<AnyPanel['columns']>[number];
type Category = NonNullable<ExhibitData['legend']>[number];

/** One declared category, resolved. */
interface Cat {
  readonly label: string;
  readonly hue: string | undefined;
  readonly style: string;
  readonly ai: boolean;
}

/** Category lookup by id and by label, case-insensitive. */
type Cats = ReadonlyMap<string, Cat>;

function resolveCats(legend: readonly Category[]): Cats {
  const out = new Map<string, Cat>();
  for (const c of legend) {
    const cat: Cat = {
      label: c.label,
      hue: c.hue,
      style: c.style ?? (c.hue !== undefined ? 'tint' : 'outline'),
      ai: c.mark === 'ai',
    };
    for (const name of [c.id, c.label]) if (name !== undefined) out.set(name.toLowerCase(), cat);
  }
  return out;
}

function catOf(cats: Cats, name: string | undefined): Cat | undefined {
  return name === undefined ? undefined : cats.get(name.toLowerCase());
}

/** The classes a category puts on a card, a chip, or a swatch. */
function catClass(cat: Cat | undefined): string {
  if (cat === undefined) return '';
  return `${cat.hue !== undefined ? ` ex-h-${cat.hue}` : ''} ex-cs-${cat.style}`;
}

const inline = (text: string): string => renderInlineMd(text);

/** A tone class for a card-like element. */
function toneClass(tone: string | undefined): string {
  return tone !== undefined && tone !== 'plain' ? ` ex-tone-${tone}` : '';
}

function renderChip(chip: Chip, cats: Cats, path: string): string {
  const text = typeof chip === 'string' ? chip : chip.text;
  const cat = typeof chip === 'string' ? undefined : catOf(cats, chip.cat);
  const icon = typeof chip === 'string' || chip.icon === undefined ? '' : iconSvg(chip.icon, 'ex-ic');
  return `<span class="ex-chip${catClass(cat)}"${bp(path)}>${icon}${escapeHtml(text)}</span>`;
}

function renderChips(chips: readonly Chip[] | undefined, cats: Cats, base: string): string {
  if (chips === undefined || chips.length === 0) return '';
  return `<div class="ex-chips"${bl(base)}>${chips.map((c, i) => renderChip(c, cats, `${base}.${i}`)).join('')}</div>`;
}

/** The sparkle that marks the part where a model reasons. */
const AI_MARK = iconSvg('sparkle', 'ex-ai');

/** Grid span styles for a card or cell inside a grid. */
function spanStyle(w: number | undefined, h: number | undefined): string {
  const parts: string[] = [];
  if (w !== undefined && w > 1) parts.push(`grid-column:span ${w}`);
  if (h !== undefined && h > 1) parts.push(`grid-row:span ${h}`);
  return parts.length > 0 ? ` style="${parts.join(';')}"` : '';
}

function renderOutput(card: Card, path: string): string {
  const o = card.output;
  if (o === undefined) return '';
  if (typeof o === 'string') {
    return `<div class="ex-out"${bp(`${path}.output`)}><div class="ex-out-label">Output</div><div class="ex-out-title">${escapeHtml(o)}</div></div>`;
  }
  return (
    `<div class="ex-out"${bp(`${path}.output`)}>` +
    `<div class="ex-out-label">${escapeHtml(o.label ?? 'Output')}</div>` +
    (o.title !== undefined ? `<div class="ex-out-title">${escapeHtml(o.title)}</div>` : '') +
    (o.body !== undefined ? `<div class="ex-out-body">${escapeHtml(o.body)}</div>` : '') +
    `</div>`
  );
}

interface CardOpts {
  /** Draw the output inside the card (false in a chain: it gets its own row). */
  readonly inlineOutput: boolean;
  /** Extra classes (bracket ends). */
  readonly extra?: string;
}

function renderCard(card: Card, cats: Cats, path: string, opts: CardOpts): string {
  const cat = catOf(cats, card.cat);
  const icon = card.icon !== undefined ? iconSvg(card.icon, 'ex-card-ic') : '';
  const num = card.num !== undefined ? `<div class="ex-num"${bp(`${path}.num`)}>${escapeHtml(String(card.num))}</div>` : '';
  const badge = card.badge !== undefined ? `<span class="ex-badge"${bp(`${path}.badge`)}>${card.badge}</span>` : '';
  const kicker = card.kicker !== undefined ? `<div class="ex-kicker"${bp(`${path}.kicker`)}>${escapeHtml(card.kicker)}</div>` : '';
  const title = `<div class="ex-title"${bp(`${path}.title`)}>${escapeHtml(card.title)}</div>`;
  const body = card.body !== undefined ? `<div class="ex-body"${bp(`${path}.body`)}>${inline(card.body)}</div>` : '';
  const quote =
    card.quote !== undefined
      ? `<div class="ex-quote"${bp(`${path}.quote`)}>${(Array.isArray(card.quote) ? card.quote : [card.quote])
          .map((q) => `<div>${escapeHtml(q)}</div>`)
          .join('')}</div>`
      : '';
  const ai = cat?.ai === true ? AI_MARK : '';
  const sections = card.sections ?? [];
  const sectionHtml =
    sections.length > 0
      ? `<div class="ex-secs"${bl(`${path}.sections`)}>${sections
          .map(
            (s, i) =>
              `<div class="ex-sec"${bp(`${path}.sections.${i}`)}><div class="ex-sec-label">${escapeHtml(s.label)}</div><div class="ex-sec-text">${inline(s.text)}</div></div>`,
          )
          .join('')}</div>`
      : '';
  const chips = renderChips(card.chips, cats, `${path}.chips`);
  const output = opts.inlineOutput ? renderOutput(card, path) : '';
  // A dark card with sections: the head is the dark band, the sections a
  // plain box beneath it (the constraint / risk column).
  const split = card.tone === 'dark' && sections.length > 0;
  const head = `<div class="ex-card-head">${num}${kicker}${title}${badge}${ai}</div>`;
  const cls =
    `ex-card${toneClass(card.tone)}${catClass(cat)}${num !== '' ? ' has-num' : ''}${icon !== '' ? ' has-ic' : ''}` +
    `${ai !== '' ? ' has-ai' : ''}${split ? ' ex-split' : ''}${opts.extra ?? ''}`;
  const rest = `${body}${quote}${sectionHtml}${chips}${output}`;
  // An icon card keeps the icon in its own column (a list) or on top (a grid).
  const rule = num !== '' ? '<i class="ex-rule" aria-hidden="true"></i>' : '';
  const inner = split
    ? `${head}<div class="ex-card-rest">${rest}</div>`
    : icon !== ''
      ? `${rule}${icon}<div class="ex-card-main">${head}${rest}</div>`
      : `${rule}${head}${rest}`;
  return `<div class="${cls}"${spanStyle(card.w, card.h)}${bp(path)}>${inner}</div>`;
}

/** Marks the first and last item of a bracketed stack, so the rail starts and ends at their centres. */
function railEnd(i: number, n: number): string {
  return `${i === 0 ? ' ex-br-first' : ''}${i === n - 1 ? ' ex-br-last' : ''}`;
}

function renderCards(p: AnyPanel, cats: Cats, base: string): string {
  const cards = p.cards ?? [];
  const layout = p.layout ?? 'stack';
  const path = `${base}.cards`;
  if (layout === 'chain') {
    // Column-major: each card sits over its own output, so the outputs line
    // up in one row whatever the card heights.
    const anyOut = cards.some((c) => c.output !== undefined);
    const cells = cards
      .map((c, i) => {
        const last = i === cards.length - 1 ? ' ex-chain-last' : '';
        const card = renderCard(c, cats, `${path}.${i}`, { inlineOutput: false, extra: last });
        const out = anyOut ? renderOutput(c, `${path}.${i}`) || `<div class="ex-out ex-out-none"></div>` : '';
        return card + out;
      })
      .join('');
    return `<div class="ex-cards ex-l-chain${anyOut ? ' has-out' : ''}" style="--n:${cards.length}"${bl(path)}>${cells}</div>`;
  }
  // A grid takes its columns from `cols`: a number of equal columns, or a
  // list of weights (one column per entry), like the board's own `cols`.
  const weighted = layout === 'grid' && Array.isArray(p.cols) ? p.cols : undefined;
  const cols =
    layout === 'grid' ? (weighted !== undefined ? weighted.length : typeof p.cols === 'number' ? p.cols : 2) : layout === 'row' ? cards.length : 1;
  const template = weighted !== undefined ? `;grid-template-columns:${gridTemplate(weighted, [])}` : '';
  const railed = p.bracket !== undefined && layout === 'stack';
  const items = cards
    .map((c, i) =>
      renderCard(c, cats, `${path}.${i}`, { inlineOutput: true, extra: railed ? ` ex-br-item${railEnd(i, cards.length)}` : '' }),
    )
    .join('');
  return `<div class="ex-cards ex-l-${layout}" style="--n:${cols}${template}"${bl(path)}>${items}</div>`;
}

/** A matrix: row labels down the left, cells across, header cells and side notes that span. */
function renderRows(p: AnyPanel, cats: Cats, base: string): string {
  const rows = p.rows ?? [];
  const head = p.head ?? [];
  const width = (cells: readonly unknown[]): number =>
    cells.reduce<number>((a, c) => a + (typeof c === 'object' && c !== null ? ((c as { w?: number }).w ?? 1) : 1), 0);
  const ncols = Math.max(1, ...rows.map((r) => width(r.cells ?? [])), width(head));
  const side = p.side;
  const hasHead = head.length > 0 || p.corner !== undefined || side?.head !== undefined;
  const pill = p.labels === 'pill';
  const railed = p.bracket !== undefined;
  const top = hasHead ? 2 : 1;
  const sideCol = ncols + 2;
  const at = (r: number, c: number, w = 1, h = 1): string =>
    ` style="grid-row:${r} / span ${h};grid-column:${c} / span ${w}"`;
  const parts: string[] = [];
  if (hasHead) {
    parts.push(`<div class="ex-mx-corner"${at(1, 1)}>${escapeHtml(p.corner ?? '')}</div>`);
    let c = 2;
    head.forEach((h, i) => {
      const text = typeof h === 'string' ? h : h.text;
      const w = typeof h === 'string' ? 1 : (h.w ?? 1);
      const sub = typeof h === 'string' || h.sub === undefined ? '' : `<div class="ex-mx-hsub">${escapeHtml(h.sub)}</div>`;
      parts.push(`<div class="ex-mx-head"${at(1, c, w)}${bp(`${base}.head.${i}`)}>${escapeHtml(text)}${sub}</div>`);
      c += w;
    });
    if (side?.head !== undefined) parts.push(`<div class="ex-mx-head ex-mx-sidehead"${at(1, sideCol)}>${escapeHtml(side.head)}</div>`);
  }
  rows.forEach((r: Row, i) => {
    const rpath = `${base}.rows.${i}`;
    const cat = catOf(cats, r.cat);
    const asCard = !pill && (r.cat !== undefined || r.tone !== undefined || r.kicker !== undefined);
    const kicker = r.kicker !== undefined ? `<div class="ex-kicker">${escapeHtml(r.kicker)}</div>` : '';
    const sub = r.sub !== undefined ? `<div class="ex-mx-sub"${bp(`${rpath}.sub`)}>${escapeHtml(r.sub)}</div>` : '';
    const body = r.body !== undefined ? `<div class="ex-mx-body"${bp(`${rpath}.body`)}>${escapeHtml(r.body)}</div>` : '';
    const labelCls = pill
      ? `ex-mx-label ex-mx-pill${toneClass(r.tone)}${catClass(cat)}`
      : asCard
        ? `ex-mx-label ex-card${toneClass(r.tone)}${catClass(cat)}`
        : 'ex-mx-label';
    const rail = railed ? ` ex-br-item${railEnd(i, rows.length)}` : '';
    parts.push(
      `<div class="${labelCls}${rail}"${at(top + i, 1)}${bp(rpath)}>${kicker}<div class="ex-mx-name"${bp(`${rpath}.label`)}>${escapeHtml(r.label)}</div>${sub}${body}</div>`,
    );
    let c = 2;
    (r.cells ?? []).forEach((cell, k) => {
      const cpath = `${rpath}.cells.${k}`;
      const on = r.tone === 'dark' ? ' ex-mx-on' : '';
      if (typeof cell === 'string') {
        parts.push(`<div class="ex-mx-cell${on}"${at(top + i, c)}${bp(cpath)}>${inline(cell)}</div>`);
        c += 1;
        return;
      }
      const w = cell.w ?? 1;
      const html = renderCard(cell, cats, cpath, { inlineOutput: true, extra: ` ex-mx-card${on}` });
      // The cell's place on the matrix grid replaces the card's own span style.
      parts.push(html.replace(/^<div class="([^"]*)"(?: style="[^"]*")?/, `<div class="$1"${at(top + i, c, w)}`));
      c += w;
    });
  });
  if (side !== undefined) {
    let r = top;
    side.items.forEach((s, i) => {
      // A note spans `h` rows, as many as are left. A note past the last row
      // takes a grid row of its own under the matrix: every note is drawn.
      const room = top + rows.length - r;
      const h = room > 0 ? Math.max(1, Math.min(s.h ?? 1, room)) : 1;
      parts.push(
        `<div class="ex-mx-side"${at(r, sideCol, 1, h)}${bp(`${base}.side.items.${i}`)}><div class="ex-mx-side-title">${escapeHtml(s.title)}</div>` +
          (s.body !== undefined ? `<div class="ex-mx-side-body">${inline(s.body)}</div>` : '') +
          `</div>`,
      );
      r += h;
    });
  }
  // Card labels (a category, a tone) carry two or three lines: a wider track.
  const cardLabels = !pill && rows.some((r) => r.cat !== undefined || r.tone !== undefined || r.kicker !== undefined);
  const labelTrack = cardLabels ? 'minmax(9rem,1.15fr)' : pill ? 'minmax(6rem,.6fr)' : 'minmax(5.5rem,.75fr)';
  const template = `${labelTrack} repeat(${ncols},minmax(0,1fr))${side !== undefined ? ' minmax(8rem,.9fr)' : ''}`;
  return `<div class="ex-mx${pill ? ' ex-mx-pills' : ''}" style="grid-template-columns:${template}"${bl(`${base}.rows`)}>${parts.join('')}</div>`;
}

/** Phase / sprint columns: a head card over a stack of cards, an optional checked foot. */
function renderColumns(p: AnyPanel, cats: Cats, base: string): string {
  const cols = p.columns ?? [];
  const anyFoot = cols.some((c) => c.foot !== undefined);
  const cells = cols
    .map((col: Column, i) => {
      const path = `${base}.columns.${i}`;
      const kicker = col.kicker !== undefined ? `<div class="ex-kicker">${escapeHtml(col.kicker)}</div>` : '';
      const sub = col.sub !== undefined ? `<div class="ex-col-sub">${escapeHtml(col.sub)}</div>` : '';
      const headCls = `ex-col-head ex-ct-${col.tone ?? 'tint'}`;
      const head = `<div class="${headCls}"${bp(path)}>${kicker}<div class="ex-col-title"${bp(`${path}.title`)}>${escapeHtml(col.title)}</div>${sub}</div>`;
      const cards = (col.cards ?? [])
        .map((c, k) => renderCard(c, cats, `${path}.cards.${k}`, { inlineOutput: true }))
        .join('');
      const body = `<div class="ex-col-body"${bl(`${path}.cards`)}>${cards}</div>`;
      const foot = anyFoot
        ? col.foot !== undefined
          ? `<div class="ex-col-foot"${bp(`${path}.foot`)}>${iconSvg('check', 'ex-ic')}${escapeHtml(col.foot)}</div>`
          : `<div class="ex-col-foot ex-col-foot-none"></div>`
        : '';
      return head + body + foot;
    })
    .join('');
  return `<div class="ex-columns${anyFoot ? ' has-foot' : ''}" style="--n:${cols.length}"${bl(`${base}.columns`)}>${cells}</div>`;
}

function renderHub(p: AnyPanel, base: string, spokes: { left: boolean; right: boolean }): string {
  const h = p.hub;
  if (h === undefined) return '';
  const lines = (h.lines ?? []).map((l) => `<div class="ex-hub-line">${escapeHtml(l)}</div>`).join('');
  const cls = `ex-hub${spokes.left ? ' spoke-l' : ''}${spokes.right ? ' spoke-r' : ''}`;
  return (
    `<div class="${cls}"><div class="ex-hub-disc"${bp(`${base}.hub`)}>` +
    (h.kicker !== undefined ? `<div class="ex-hub-kicker">${escapeHtml(h.kicker)}</div>` : '') +
    `<div class="ex-hub-title">${escapeHtml(h.title)}</div>` +
    (h.sub !== undefined ? `<div class="ex-hub-sub">${escapeHtml(h.sub)}</div>` : '') +
    (lines !== '' ? `<div class="ex-hub-lines">${lines}</div>` : '') +
    `</div></div>`
  );
}

/** A nested block (`{ type, …data }`) drawn by its own renderer, without its frame head. */
function renderEmbedded(block: { readonly type: string }): string {
  const data: Record<string, unknown> = { ...block };
  delete data.type;
  const type = block.type;
  if (typeof type !== 'string' || !isBlockType(type)) return '';
  const fn = (htmlRenderers as unknown as Record<string, (d: unknown) => string>)[type];
  // A nested block passes the same gate a top-level block does (gate.ts).
  return fn !== undefined ? `<div class="ex-embed ex-embed-${escapeHtml(type)}">${gated(type, data, () => fn(data))}</div>` : '';
}

/** The CSS grid template for a `cols` value; omitted, one track per panel (`auto` for an arrow). */
function gridTemplate(cols: ExhibitData['cols'], panels: readonly AnyPanel[]): string {
  if (cols === undefined) {
    return panels.map((p) => (p.arrow !== undefined ? 'auto' : 'minmax(0,1fr)')).join(' ');
  }
  if (typeof cols === 'number') return `repeat(${cols},minmax(0,1fr))`;
  return cols.map((c) => (c === 'auto' ? 'auto' : `minmax(0,${c}fr)`)).join(' ');
}

/** The panel's place on its grid: explicit start column and row, and spans. */
function placeStyle(p: AnyPanel, ncols: number): string {
  const w = p.w === 'full' ? ncols : (p.w ?? 1);
  const col = p.col !== undefined ? `${p.col} / span ${w}` : w > 1 ? `span ${w}` : undefined;
  const row = p.row !== undefined ? `${p.row} / span ${p.h ?? 1}` : (p.h ?? 1) > 1 ? `span ${p.h}` : undefined;
  const vars = [col !== undefined ? `--ex-c:${col}` : '', row !== undefined ? `--ex-r:${row}` : ''].filter((s) => s !== '');
  return vars.length > 0 ? ` style="${vars.join(';')}"` : '';
}

const ARROW_ICON: Readonly<Record<string, string>> = {
  right: 'arrow-right',
  left: 'arrow-left',
  down: 'arrow-down',
  up: 'arrow-up',
};

function renderPanel(
  p: AnyPanel,
  cats: Cats,
  base: string,
  ncols: number,
  spokes: { left: boolean; right: boolean },
): string {
  const place = placeStyle(p, ncols);
  if (p.arrow !== undefined) {
    return (
      `<div class="ex-arrow ex-a-${p.arrow}"${place}${bp(base)}>` +
      `<span class="ex-arrow-disc">${iconSvg(ARROW_ICON[p.arrow] ?? 'arrow-right', 'ex-arrow-ic')}</span></div>`
    );
  }
  const tone = p.tone ?? 'bare';
  const eyebrow = p.eyebrow !== undefined ? `<div class="ex-eyebrow"${bp(`${base}.eyebrow`)}>${escapeHtml(p.eyebrow)}</div>` : '';
  const icon = p.icon !== undefined ? iconSvg(p.icon, 'ex-panel-ic') : '';
  const kicker = p.kicker !== undefined ? `<div class="ex-kicker"${bp(`${base}.kicker`)}>${escapeHtml(p.kicker)}</div>` : '';
  const title = p.title !== undefined ? `<div class="ex-ptitle"${bp(`${base}.title`)}>${escapeHtml(p.title)}</div>` : '';
  const sub = p.sub !== undefined ? `<div class="ex-psub"${bp(`${base}.sub`)}>${escapeHtml(p.sub)}</div>` : '';
  const head = kicker !== '' || title !== '' || sub !== '' ? `<div class="ex-phead">${icon}<div class="ex-phead-text">${kicker}${title}${sub}</div></div>` : icon;
  let main = '';
  if (p.cards !== undefined) main = renderCards(p, cats, base);
  else if (p.rows !== undefined) main = renderRows(p, cats, base);
  else if (p.columns !== undefined) main = renderColumns(p, cats, base);
  else if (p.hub !== undefined) main = renderHub(p, base, spokes);
  else if (p.text !== undefined) main = `<div class="ex-text"${bp(`${base}.text`)}>${inline(p.text)}</div>`;
  else if (p.list !== undefined) {
    main = `<ul class="ex-list"${bl(`${base}.list`)}>${p.list.map((l, i) => `<li${bp(`${base}.list.${i}`)}>${inline(l)}</li>`).join('')}</ul>`;
  } else if (p.block !== undefined) main = renderEmbedded(p.block);
  else if ('panels' in p && p.panels !== undefined) main = renderGrid(p.panels, p.cols, cats, `${base}.panels`, 'ex-sub');
  const chips = renderChips(p.chips, cats, `${base}.chips`);
  const note = p.note !== undefined ? `<div class="ex-note"${bp(`${base}.note`)}>${inline(p.note)}</div>` : '';
  const vertical = tone === 'bar' && (p.upright === true || ((p.h ?? 1) > 1 && p.w === undefined)) ? ' ex-bar-v' : '';
  const cls =
    `ex-panel ex-pt-${tone}${vertical}` +
    `${p.bracket !== undefined ? ` ex-br ex-br-${p.bracket}` : ''}` +
    `${p.align !== undefined ? ` ex-al-${p.align}` : ''}`;
  return `<section class="${cls}"${place}${bp(base)}>${eyebrow}<div class="ex-box">${head}${main}${chips}${note}</div></section>`;
}

function renderGrid(
  panels: readonly AnyPanel[],
  cols: ExhibitData['cols'],
  cats: Cats,
  base: string,
  cls: string,
): string {
  const ncols = exhibitColumnCount(cols, panels.length);
  const html = panels
    .map((p, i) => {
      // A hub draws a spoke toward each neighbour whose bracket faces it.
      const prev = panels[i - 1];
      const next = panels[i + 1];
      const spokes = { left: prev?.bracket === 'right', right: next?.bracket === 'left' };
      return renderPanel(p, cats, `${base}.${i}`, ncols, spokes);
    })
    .join('');
  return `<div class="${cls}" style="grid-template-columns:${gridTemplate(cols, panels)}"${bl(base)}>${html}</div>`;
}

/** The swatch a legend entry draws: a small copy of the cards it stands for. */
function renderLegend(legend: readonly Category[], cats: Cats): string {
  if (legend.length === 0) return '';
  const items = legend
    .map((c, i) => {
      const cat = catOf(cats, c.id ?? c.label);
      return `<span class="ex-lg-item"${bp(`legend.${i}`)}><span class="ex-sw${catClass(cat)}">${cat?.ai === true ? AI_MARK : ''}</span>${escapeHtml(c.label)}</span>`;
    })
    .join('');
  return `<div class="ex-legend"${bl('legend')}>${items}</div>`;
}

export function renderExhibit(data: ExhibitData): string {
  const legend = data.legend ?? [];
  const cats = resolveCats(legend);
  const tag = data.tag !== undefined ? `<div class="ex-top"><span class="ex-tag"${bp('tag')}>${escapeHtml(data.tag)}</span></div>` : '';
  const grid = renderGrid(data.panels, data.cols, cats, 'panels', 'ex-grid');
  const take = data.takeaway !== undefined ? `<div class="ex-take"${bp('takeaway')}>${inline(data.takeaway)}</div>` : '';
  const source = data.source !== undefined ? `<div class="ex-src"${bp('source')}>${inline(data.source)}</div>` : '';
  const desc = data.description !== undefined ? `<p class="ex-desc"${bp('description')}>${escapeHtml(data.description)}</p>` : '';
  return `<div class="ex">${desc}${tag}${grid}${take}${renderLegend(legend, cats)}${source}</div>`;
}
