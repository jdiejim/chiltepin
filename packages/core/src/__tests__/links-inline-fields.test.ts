/**
 * Links in block fields (`links.ts` › `proseLinks`). The link check reads
 * every field the renderer draws as inline Markdown — the same list the
 * inline lint reads (`INLINE_MD_FIELDS`). It once kept a list of its own
 * (callout, pullquote, prose, scqa), so a dangling link in a table cell or
 * an exhibit text passed the check and broke on the page.
 */

import { describe, expect, it } from 'vitest';
import { INLINE_MD_FIELDS, inlineMdStrings } from '../inline.js';
import { lintLocalLinks, proseLinks } from '../links.js';
import { parseDocument } from '../parser.js';
import { resolveRefs } from '../resolve.js';
import type { BlockType } from '../types.js';

const fence = (type: string, body: string) => '```' + type + '\n' + body + '\n```\n';
const dangling = (md: string) =>
  lintLocalLinks(parseDocument(md, 'guide'), 'guide.md').map((d) => `${String(d.line)} ${d.code} ${d.value ?? ''}`);

describe('a dangling link in an inline-Markdown field is an error', () => {
  it('in a table cell, a column label, the foot and the note', () => {
    const md = fence(
      'table',
      'columns: [Name, { label: "See [docs](#nope-label)" }]\nrows:\n  - [A, "[cell](#nope-cell)"]\n  - [B, { v: "[object cell](#nope-v)" }]\nfoot: [Total, "[foot](#nope-foot)"]\nnote: "Source: [ledger](#nope-note)"',
    );
    expect(dangling(md)).toEqual([
      '1 E_DANGLING_LINK #nope-label',
      '1 E_DANGLING_LINK #nope-cell',
      '1 E_DANGLING_LINK #nope-v',
      '1 E_DANGLING_LINK #nope-foot',
      '1 E_DANGLING_LINK #nope-note',
    ]);
  });

  it('in an exhibit text, list, card body and takeaway', () => {
    const md = fence(
      'exhibit',
      'takeaway: "Read [the plan](#nope-takeaway)."\npanels:\n  - text: "Start [here](#nope-text)"\n  - list: ["One [item](#nope-list)"]\n  - cards:\n      - { title: Card, body: "A [body](#nope-card)" }',
    );
    expect(dangling(md)).toEqual([
      '1 E_DANGLING_LINK #nope-takeaway',
      '1 E_DANGLING_LINK #nope-text',
      '1 E_DANGLING_LINK #nope-list',
      '1 E_DANGLING_LINK #nope-card',
    ]);
  });

  it('still in a callout body, on the fence line', () => {
    expect(dangling('Intro.\n\n' + fence('callout', 'body: "A [link](#nope)"'))).toEqual(['3 E_DANGLING_LINK #nope']);
  });

  it('a link that resolves draws nothing', () => {
    const md = '## Order flow\n\n' + fence('table', 'columns: [Name, Link]\nrows:\n  - [A, "[flow](#order-flow)"]');
    expect(dangling(md)).toEqual([]);
  });

  it('a link to another document is checked against the set', () => {
    const doc = parseDocument(fence('table', 'columns: [Link]\nrows:\n  - ["[x](missing-doc#seq)"]\n  - ["[y](other#known)"]'), 'guide');
    const other = parseDocument(fence('callout', 'id: known\nbody: hi'), 'other');
    const diags = resolveRefs([
      { doc, file: 'guide.md' },
      { doc: other, file: 'other.md' },
    ]).diagnostics;
    expect(diags.map((d) => `${d.code} ${d.value ?? ''}`)).toEqual(['E_DANGLING_LINK missing-doc#seq']);
  });
});

describe('a field that is not inline Markdown is not a link', () => {
  it('a callout title prints its brackets as text', () => {
    expect(dangling(fence('callout', 'title: "See [docs](#nope)"\nbody: Plain body.'))).toEqual([]);
  });

  it('code inside a field is not a link', () => {
    expect(dangling(fence('table', 'columns: [Syntax]\nrows:\n  - ["`[text](#anchor)`"]'))).toEqual([]);
  });
});

describe('the field list is the one the renderer uses', () => {
  it('proseLinks reads exactly the strings of inlineMdStrings, for every listed block', () => {
    for (const kind of Object.keys(INLINE_MD_FIELDS) as BlockType[]) {
      const data = sample(kind, '[x](#target)');
      const doc = { slug: 't', segments: [{ kind, raw: '', line: 1, data }] } as unknown as Parameters<typeof proseLinks>[0];
      expect(inlineMdStrings(kind, data).length).toBeGreaterThan(0);
      expect(proseLinks(doc)).toHaveLength(inlineMdStrings(kind, data).length);
    }
  });
});

/** Builds data that holds `text` at the end of every path spec of `kind` (`rows[][].v`, `panels[].list[]`). */
function sample(kind: BlockType, text: string): unknown {
  const root: Record<string, unknown> = {};
  for (const spec of INLINE_MD_FIELDS[kind] ?? []) {
    const steps = spec.match(/[^.[\]]+|\[\]/g) ?? [];
    let node: unknown = root;
    steps.forEach((step, i) => {
      const last = i === steps.length - 1;
      const child: unknown = last ? text : steps[i + 1] === '[]' ? [] : {};
      if (step === '[]') {
        (node as unknown[]).push(child);
        node = child;
        return;
      }
      const obj = node as Record<string, unknown>;
      if (last || obj[step] === undefined) obj[step] = child;
      node = obj[step];
    });
  }
  return root;
}
