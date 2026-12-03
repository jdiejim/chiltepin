/**
 * Three consulting-slide shapes on existing blocks, in core: the `gantt`
 * schedule (workstream heads, bar categories, freeze bands, milestone flags,
 * the present), the `figure` callouts, and the `table` column highlight's
 * contract note. What each schema accepts, and what it refuses with a fix.
 */

import { describe, expect, it } from 'vitest';
import { formatBlockContract } from '../blocks/contract.js';
import { lintDensity } from '../density.js';
import { parseDocument } from '../parser.js';
import { validateDocument } from '../validate.js';

function doc(type: string, body: string): ReturnType<typeof parseDocument> {
  return parseDocument('```' + type + '\n' + body.trim() + '\n```\n', 'tmp');
}

function schemaErrors(type: string, body: string): string[] {
  return validateDocument(doc(type, body), 'tmp.md')
    .filter((d) => d.code === 'E_SCHEMA')
    .map((d) => d.message);
}

const SCHEDULE = `
periods: [Feb 2, Feb 9, Feb 16, Feb 23, Mar 2, Mar 9]
now: 1.5
legend:
  - { id: core, label: Shared service }
  - { id: local, label: Site rules, hue: teal, style: dashed }
bands:
  - { start: 4, span: 1, label: Freeze }
milestones:
  - { at: 3, label: First site goes live }
tasks:
  - { label: Shared service, group: true }
  - { label: Intake, start: 0, span: 2, kind: active, note: Label scan and grading }
  - { label: Refunds, start: 2, span: 2, cat: core }
  - { label: Sites, group: true }
  - { label: North rules, start: 3, span: 2, cat: local }
  - { label: South rules, start: 4, span: 2, cat: Site rules, kind: current }
`;

describe('gantt schedule schema', () => {
  it('a schedule with heads, categories, a band, a flag and the present validates clean', () => {
    expect(validateDocument(doc('gantt', SCHEDULE), 'tmp.md')).toEqual([]);
  });

  it('`now` is a period position, or a position with its own label', () => {
    expect(schemaErrors('gantt', 'periods: [A, B]\nnow: { at: 1, label: Week 2 }\ntasks: [{ label: X, start: 0 }]')).toEqual([]);
    expect(schemaErrors('gantt', 'periods: [A, B]\nnow: -1\ntasks: [{ label: X, start: 0 }]').join()).toMatch(/count from 0/);
  });

  it('a group row draws no bar', () => {
    const errs = schemaErrors('gantt', 'periods: [A, B]\ntasks:\n  - { label: Team, group: true, start: 0, span: 1 }');
    expect(errs.join()).toMatch(/group row heads a workstream and draws no bar — move start, span/);
  });

  it('a `cat` names a legend entry, by id or label in any case', () => {
    const errs = schemaErrors(
      'gantt',
      'legend: [{ id: core, label: Shared }]\ntasks:\n  - { label: A, cat: CORE }\n  - { label: B, cat: shared }\n  - { label: C, cat: core-team }',
    );
    expect(errs).toEqual(['gantt: tasks.2.cat: cat "core-team" names no legend entry — use one of: core']);
    expect(schemaErrors('gantt', 'tasks: [{ label: A, cat: core }]').join()).toMatch(/declare the category in `legend`/);
  });

  it('a legend name is declared once', () => {
    const errs = schemaErrors('gantt', 'legend:\n  - { id: a, label: Core }\n  - { id: core, label: Other }\ntasks: [{ label: X }]');
    expect(errs.join()).toMatch(/legend entry "core" is declared twice/);
  });

  it('`kind: done` and `kind: milestone` set their own look, so they refuse a `cat`', () => {
    const errs = schemaErrors('gantt', 'legend: [{ id: core, label: Core }]\ntasks:\n  - { label: A, cat: core, kind: done }\n  - { label: B, cat: core, kind: milestone }');
    expect(errs).toHaveLength(2);
    expect(errs[0]).toMatch(/kind: done sets the bar's own look/);
    // `active` keeps its category: the accent wins the colour, the dash stays.
    expect(schemaErrors('gantt', 'legend: [{ id: core, label: Core }]\ntasks: [{ label: A, cat: core, kind: active }]')).toEqual([]);
  });

  it('bands, flags and the present stay inside the periods', () => {
    const errs = schemaErrors(
      'gantt',
      'periods: [A, B, C]\nnow: 3.5\nbands:\n  - { start: 3, label: Freeze }\n  - { start: 2, span: 2, label: Close }\nmilestones:\n  - { at: 4, label: Late }\ntasks: [{ label: X }]',
    );
    expect(errs).toHaveLength(4);
    expect(errs.join('\n')).toMatch(/band starts past the last period — periods count from 0, so the last one starts at 2/);
    expect(errs.join('\n')).toMatch(/4 is past the last period — the 3 periods end at 3/);
    // The right edge of the last period is a real position.
    expect(schemaErrors('gantt', 'periods: [A, B, C]\nnow: 3\nbands: [{ start: 2, label: Freeze }]\ntasks: [{ label: X }]')).toEqual([]);
  });

  it('a band names what the shading means', () => {
    expect(schemaErrors('gantt', 'bands: [{ start: 0 }]\ntasks: [{ label: X }]').join()).toMatch(/label/);
  });

  it('the contract prints every new field with its note', () => {
    const text = formatBlockContract('gantt');
    for (const want of ['legend[]', 'bands[]', 'milestones[]', 'now: number | { at*', 'tasks[].group:', 'legend[].style:']) {
      expect(text).toContain(want);
    }
  });
});

describe('figure callouts schema', () => {
  const SHOT = `
src: ../assets/console.png
alt: The returns console
callouts:
  - { x: 12, y: 8, title: Queue, body: Cases waiting for a grade }
  - { x: 70, y: 55.5, title: Refund panel }
key: below
`;

  it('callouts with a key validate clean', () => {
    expect(validateDocument(doc('figure', SHOT), 'tmp.md')).toEqual([]);
  });

  it('a callout sits on the image: 0 to 100 percent', () => {
    const errs = schemaErrors('figure', 'src: a.png\ncallouts:\n  - { x: 120, y: -4, title: Off }');
    expect(errs).toHaveLength(2);
    expect(errs[0]).toMatch(/0 to 100 percent/);
  });

  it('`key` needs callouts to place', () => {
    expect(schemaErrors('figure', 'src: a.png\nkey: side').join()).toMatch(/`key` places the key of the `callouts`/);
  });

  it('past eight callouts the density budget warns', () => {
    const many = Array.from({ length: 9 }, (_, i) => `  - { x: ${i * 10}, y: 50, title: Part ${i + 1} }`).join('\n');
    const warns = lintDensity(doc('figure', `src: a.png\ncallouts:\n${many}`), 'tmp.md');
    expect(warns.map((d) => d.code)).toEqual(['W_DENSE_BLOCK']);
  });
});

describe('table column highlight contract', () => {
  it('says what a highlighted column draws, and that a cell highlight still shows in it', () => {
    const text = formatBlockContract('table');
    expect(text).toMatch(/columns\[\]\.highlight: tints the whole column and sets its head in the label colour/);
  });
});
