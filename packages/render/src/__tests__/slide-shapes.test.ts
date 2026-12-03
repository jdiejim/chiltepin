/**
 * Three consulting-slide shapes on existing blocks, as drawn: the `gantt`
 * schedule (workstream heads, category bars, freeze bands, milestone flags,
 * the present, bar notes), the `table` column highlight (the label wash,
 * not the accent), and the `figure` callouts (badges on the image and the
 * key, from one list). Tokens only; integer geometry; nothing cut silently.
 */

import { describe, expect, it } from 'vitest';
import { renderFigure } from '../blocks/figure.js';
import { renderGantt } from '../blocks/gantt.js';
import { renderTable } from '../blocks/table.js';
import { collectCuts } from '../svg/wrapText.js';
import { DARK_SET, LIGHT_SET } from '../css.js';

type Gantt = Parameters<typeof renderGantt>[0];

const PERIODS = ['Feb 2', 'Feb 9', 'Feb 16', 'Feb 23', 'Mar 2', 'Mar 9', 'Mar 16', 'Mar 23'];

const SCHEDULE: Gantt = {
  periods: PERIODS,
  now: 1.5,
  legend: [
    { id: 'core', label: 'Shared service' },
    { id: 'local', label: 'Site rules', hue: 'teal', style: 'dashed' },
    { id: 'gate', label: 'Ops review', style: 'dark' },
    { id: 'unused', label: 'Never drawn', hue: 'rose' },
  ],
  bands: [{ start: 6, span: 1, label: 'Freeze' }],
  milestones: [{ at: 4, label: 'First site goes live' }],
  tasks: [
    { label: 'Shared service', group: true },
    { label: 'Design review', start: 1, span: 1, cat: 'gate' },
    { label: 'Intake', start: 1, span: 2, kind: 'active', note: 'Label scan and grading' },
    { label: 'Sites', group: true },
    { label: 'North rules', start: 4, span: 2, cat: 'local' },
    { label: 'Late rules', start: 6, span: 2, cat: 'Site rules', kind: 'current', note: 'After the freeze' },
  ],
};

/** Every number in an SVG geometry attribute. */
function coords(svg: string): number[] {
  return [...svg.matchAll(/\s(?:x|y|x1|x2|y1|y2|width|height)="(-?[\d.]+)"/g)].map((m) => Number(m[1]));
}

describe('gantt schedule', () => {
  const html = renderGantt(SCHEDULE);

  it('a group row is a small-caps head with a rule above, and no bar', () => {
    expect(html).toMatch(/<g data-bp="tasks\.0"><text x="20" y="\d+" class="gt-group" data-bp="tasks\.0\.label">Shared service<\/text><\/g>/);
    // the second head has its rule; neither head draws a rect
    expect(html).toMatch(/<g data-bp="tasks\.3"><line [^>]*stroke="var\(--rule\)"[^>]*\/><text [^>]*class="gt-group"/);
    for (const i of [0, 3]) expect(new RegExp(`<g data-bp="tasks\\.${i}">(.*?)</g>`).exec(html)?.[1]).not.toContain('<rect');
  });

  it('a category draws its look, and the legend names only the categories in use', () => {
    const north = /<g data-bp="tasks\.4">.*?<rect ([^>]*)\/>/.exec(html)?.[1] ?? '';
    expect(north).toContain('fill="var(--paper)" stroke="var(--hue-teal)" stroke-width="1.25" stroke-dasharray="4 3"');
    const review = /<g data-bp="tasks\.1">.*?<rect ([^>]*)\/>/.exec(html)?.[1] ?? '';
    expect(review).toContain('fill="var(--emph)"');
    expect(html).toContain('Site rules</span>');
    expect(html).toContain('Ops review</span>');
    expect(html).not.toContain('Never drawn');
  });

  it('the work happening now takes the accent and keeps its category dash', () => {
    const late = /<g data-bp="tasks\.5">.*?<rect ([^>]*)\/>/.exec(html)?.[1] ?? '';
    expect(late).toContain('fill="var(--accent-tint)" stroke="var(--accent)" stroke-width="1.5" stroke-dasharray="4 3"');
    expect(html).toContain('in progress</span>');
  });

  it('a band shades its periods under every row, with its label at the top and in the legend', () => {
    expect(html).toMatch(/<g data-bl="bands"><rect x="(\d+)" y="28" width="64" height="\d+" fill="var\(--rule\)" data-bp="bands\.0"\/><\/g>/);
    expect(html).toMatch(/class="t-eyebrow" text-anchor="middle" data-bp="bands\.0\.label">Freeze<\/text>/);
    expect(html).toContain('Freeze</span>');
    // The band is drawn before the period hairlines and the bars.
    expect(html.indexOf('data-bl="bands"')).toBeLessThan(html.indexOf('data-bl="periods"'));
  });

  it('a milestone is a label-coloured line with its words; now is an ink line with a pill', () => {
    expect(html).toMatch(/<line x1="(\d+)" y1="\d+" x2="\1" y2="\d+" stroke="var\(--label\)" stroke-width="1.25" data-bp="milestones\.0"\/>/);
    expect(html).toMatch(/class="gt-flag" data-bp="milestones\.0\.label">First site goes live<\/text>/);
    expect(html).toMatch(/<line x1="(\d+)" y1="\d+" x2="\1" y2="\d+" stroke="var\(--ink\)" stroke-width="1\.25" data-bp="now"\/>/);
    expect(html).toMatch(/<rect [^>]*rx="7" fill="var\(--ink\)"\/><text [^>]*class="gt-now"[^>]*>Today<\/text>/);
    expect(renderGantt({ ...SCHEDULE, now: { at: 2, label: 'Week 3' } })).toMatch(/class="gt-now"[^>]*>Week 3<\/text>/);
  });

  it('a note sits after its bar, or before it when the bar ends at the right edge', () => {
    expect(html).toMatch(/class="gt-note" data-bp="tasks\.2\.note">Label scan and grading<\/text>/);
    expect(html).toMatch(/class="gt-note" text-anchor="end" data-bp="tasks\.5\.note">After the freeze<\/text>/);
  });

  it('flags that would overlap take separate lanes; each lane pushes the rows down', () => {
    const one = renderGantt({ periods: PERIODS, milestones: [{ at: 2, label: 'Pilot opens' }], tasks: [{ label: 'A', start: 0 }] });
    const two = renderGantt({
      periods: PERIODS,
      milestones: [
        { at: 2, label: 'Pilot opens to two teams' },
        { at: 3, label: 'Second wave' },
      ],
      tasks: [{ label: 'A', start: 0 }],
    });
    const ys = [...two.matchAll(/y="(\d+)" class="gt-flag"/g)].map((m) => Number(m[1]));
    expect(new Set(ys).size).toBe(2);
    const h = (svg: string): number => Number(/viewBox="0 0 \d+ (\d+)"/.exec(svg)?.[1]);
    expect(h(two) - h(one)).toBe(18);
    // The first lane also leaves a 4px gap above the first row.
    const plain = renderGantt({ periods: PERIODS, tasks: [{ label: 'A', start: 0 }] });
    expect(h(one) - h(plain)).toBe(22);
  });

  it('a schedule with no new fields draws exactly as before: same period heads, no lanes', () => {
    const old = renderGantt({ periods: ['Q1', 'Q2'], tasks: [{ label: 'A', start: 0, span: 1, kind: 'done' }, { label: 'B', start: 1, span: 1 }] });
    // The gutter (136 + 20), two 64px columns, 20px pads; head row 34, two 30px rows, 14 below.
    expect(old).toContain('viewBox="0 0 324 108"');
    expect(old).toContain('<rect x="180" y="40" width="56" height="18" rx="2" fill="var(--ink)" stroke="var(--ink)" stroke-width="1"/>');
    expect(old).not.toMatch(/gt-(group|flag|now|note)/);
  });

  it('the gutter widens to keep each task label on one line, so one long label does not make every row taller', () => {
    const svg = renderGantt({ periods: ['Q1', 'Q2'], tasks: [{ label: 'Load and failure tests', start: 0 }, { label: 'B', start: 1 }] });
    expect(svg).toMatch(/viewBox="0 0 \d+ 108"/); // 34 + two 30px rows + 14
    expect(svg).toMatch(/class="t-name" data-bp="tasks\.0\.label">Load and failure tests<\/text>/);
  });

  it('geometry stays on the integer grid, and colours are tokens', () => {
    for (const n of coords(html)) expect(Number.isInteger(n) || Number.isInteger(n * 2), String(n)).toBe(true);
    expect(html).not.toMatch(/#[0-9a-f]{3,8}\b/i);
  });

  it('a long flag or note is cut with its full text kept and the cut reported', () => {
    const long = 'A milestone label long enough that no side of the line can hold it in this small chart';
    const { value, cuts } = collectCuts(() =>
      renderGantt({ periods: ['A', 'B', 'C'], milestones: [{ at: 1.5, label: long }], tasks: [{ label: 'X', start: 0, note: long }] }),
    );
    expect(value).toContain(`<title>${long}</title>`);
    expect(cuts.map((c) => c.path).sort()).toEqual(['milestones.0.label', 'tasks.0.note']);
  });
});

describe('table column highlight', () => {
  const html = renderTable({
    columns: ['Failure', { label: 'Check before payout', highlight: true }, 'Owner'],
    rows: [
      ['Paid twice', 'Idempotency key', 'Refunds'],
      ['Wrong amount', { v: 'Recomputed from the lines', highlight: true }, 'Refunds'],
    ],
  });

  it('marks the head and every cell of the column with the column class', () => {
    expect(html).toContain('<th scope="col" class="col-hi"');
    expect(html.match(/<td class="col-hi"/g)).toHaveLength(1);
    // A highlighted cell inside the column keeps its own accent class too.
    expect(html).toContain('<td class="col-hi hi"');
  });

  it('the label tint is a token in both sets, where ink, muted and label clear 4.5:1', () => {
    const lum = (hex: string): number => {
      const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * (c[0] ?? 0) + 0.7152 * (c[1] ?? 0) + 0.0722 * (c[2] ?? 0);
    };
    const ratio = (a: string, b: string): number => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
    for (const set of [LIGHT_SET, DARK_SET]) {
      const t = (name: string): string => new RegExp(`--${name}:(#[0-9a-f]{6})`).exec(set)?.[1] ?? '';
      const tint = t('label-tint');
      expect(tint).toMatch(/^#[0-9a-f]{6}$/);
      for (const text of ['ink', 'muted', 'label']) expect(ratio(t(text), tint), text).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe('figure callouts', () => {
  const html = renderFigure({
    src: 'console.png',
    alt: 'The returns console',
    caption: 'The console a grader sees.',
    width: 560,
    callouts: [
      { x: 12, y: 8.25, title: 'Queue', body: 'Cases waiting for a grade' },
      { x: 100, y: 55, title: 'Refund panel' },
    ],
  });

  it('puts each badge at its point on the image, numbered in list order', () => {
    expect(html).toContain('<div class="fig-shot" style="max-width:560px"><img class="fig-img" src="console.png" alt="The returns console">');
    expect(html).toContain('<span class="fig-badge fig-pin" style="left:12%;top:8.3%" aria-hidden="true" data-bp="callouts.0">1</span>');
    expect(html).toContain('<span class="fig-badge fig-pin" style="left:100%;top:55%" aria-hidden="true" data-bp="callouts.1">2</span>');
  });

  it('explains each number in the key, from the same list item', () => {
    expect(html).toContain('<ol class="fig-key" data-bl="callouts">');
    expect(html).toMatch(/<li class="fig-key-item" data-bp="callouts\.0"><span class="fig-badge">1<\/span>.*Queue.*Cases waiting for a grade/);
    expect(html).toMatch(/<li class="fig-key-item" data-bp="callouts\.1"><span class="fig-badge">2<\/span>.*Refund panel<\/span><\/span><\/li>/);
    expect(html).toContain('<figcaption class="fig-cap" data-bp="caption">The console a grader sees.</figcaption>');
  });

  it('`key: below` puts the key under the image; a figure without callouts keeps its old markup', () => {
    expect(renderFigure({ src: 'a.png', callouts: [{ x: 1, y: 1, title: 'A' }], key: 'below' })).toContain('<figure class="fig fig-callouts fig-key-below">');
    expect(renderFigure({ src: 'a.png', alt: 'A', width: 300 })).toBe(
      '<figure class="fig"><img class="fig-img" src="a.png" alt="A" style="max-width:300px"></figure>',
    );
  });
});
