/**
 * Pins the skill rules that make a doc great, not merely valid. Each test
 * guards a failure seen in the eval corpus:
 *
 * - every doc ended on a "What we assumed" list — the skill asked for it;
 * - the hub grew past what an agent reads on every task;
 * - the routing table sent part-of to `composition` and topology to `graph`;
 * - per-kind recipes, worked derivations, and `chiltepin new adr` templates
 *   gave every "ADR" or "runbook" the same sections, whatever the request
 *   said — so the outline now comes from the request and its facts only;
 * - authors painted every item with `accent`, because nothing said it marks
 *   one focus.
 */

import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { BLOCK_TYPES, describeBlockSchema, type FieldNode } from 'chiltepin-core';
import { skillDir } from '../commands/init.js';

const SKILL_DIR = skillDir();
const read = (rel: string): string => readFileSync(join(SKILL_DIR, rel), 'utf8');

function walkMd(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walkMd(join(dir, e.name)) : e.name.endsWith('.md') ? [join(dir, e.name)] : [],
  );
}

const words = (md: string): number => md.split(/\s+/).filter((w) => w.length > 0).length;

describe('the hub (SKILL.md)', () => {
  const skill = read('SKILL.md');

  it('opens with the target a great doc meets', () => {
    expect(skill).toContain('## What a great doc looks like');
    expect(skill).toContain('the answer,\nthen the number or limit that forces it');
    expect(skill).toContain('The doc ends on what happens next');
  });

  it('step 6 runs `chiltepin review` and checks the ending', () => {
    const step6 = skill.slice(skill.indexOf('6. **REVIEW'), skill.indexOf('7. **HANDOFF'));
    expect(step6).toContain('chiltepin review <file>');
    expect(step6).toContain('The last section says what to do or decide next');
    expect(step6).toContain('The opening gives the answer');
  });

  it('stays a fast path: the hub is at most 2,200 words', () => {
    // Measured 2,673 before the 2026-10 rewrite; the routing table is now
    // question → family file → trap, and the detail lives in the references.
    expect(words(skill)).toBeLessThanOrEqual(2200);
  });

  it('every reference path the hub names exists', () => {
    for (const m of skill.matchAll(/`(reference\/[a-z/-]+\.md)`/g)) {
      expect(existsSync(join(SKILL_DIR, m[1] ?? '')), `${m[1]}`).toBe(true);
    }
  });

  it('routes part-of to tree, proportions to treemap, and topology away from graph', () => {
    const row = (q: string): string => skill.split('\n').find((l) => l.startsWith(`| ${q}`)) ?? '';
    expect(row('What is it made of?')).toContain('part-of → `tree`');
    expect(row('What is it made of?')).toContain('`treemap` (more than 6 parts)');
    expect(row('What is it made of?')).toContain('an AND of access checks → `composition`');
    expect(row('What runs where')).toContain('topology → `block`');
    expect(row('What runs where')).toContain('Not `graph`');
  });

  it('routes design systems, strategy, and branching', () => {
    for (const t of ['palette', 'typescale', 'dodont', 'inventory', 'swot', 'wardley', 'scenarios', 'okr', 'persona', 'venn', 'gitgraph']) {
      expect(skill, t).toContain(`\`${t}\``);
    }
  });

  it('states the same paragraph caps as the prose lint (6 descriptive, 3 procedural)', () => {
    expect(skill).toContain('paragraph holds 6 sentences at most and a procedure 3');
    expect(read('reference/style-ste.md')).toContain('6 sentences at most; procedural paragraphs, 3');
  });
});

describe('the ending rule', () => {
  it('no skill file asks for a closing assumptions list', () => {
    for (const f of walkMd(SKILL_DIR)) {
      expect(readFileSync(f, 'utf8'), f).not.toMatch(/What we assumed/i);
    }
  });

  it('the ending follows from what the reader does next, never from a kind of doc', () => {
    const outline = read('reference/outline.md');
    const ending = outline.slice(outline.indexOf('## How the doc ends'), outline.indexOf('## Reader questions by moment'));
    expect(ending).toContain('It does not follow from\nthe kind of document');
    expect(ending).toContain('Never end on a summary, on caveats, or on a list of assumptions');
    // One row per thing a reader does next, each with a block to end on.
    expect(ending.split('\n').filter((l) => l.startsWith('| ')).length).toBeGreaterThanOrEqual(7);
  });
});

describe('the outline comes from the request', () => {
  const skill = read('SKILL.md');
  const outline = read('reference/outline.md');

  it('the hub says so, and step 2 sends the agent to outline.md', () => {
    expect(skill).toContain('A great doc is built from the request');
    expect(skill).toContain('No kind of document has a fixed outline');
    const step2 = skill.slice(skill.indexOf('2. **PLAN'), skill.indexOf('3. **CONTRACT'));
    expect(step2).toContain('`reference/outline.md`');
    expect(step2).toContain('Never add\n   a section because docs of this kind usually have one');
    expect(step2).toContain("Keep the request's order");
  });

  it('step 1 reads the request for what it fixes before it reads it for facts', () => {
    const step1 = skill.slice(skill.indexOf('1. **GROUND'), skill.indexOf('2. **PLAN'));
    expect(step1).toContain('read the request twice');
    expect(step1).toContain('the sections and order it names');
  });

  it('step 6 checks the request\'s own sections, and the hand-off says what changed', () => {
    const step6 = skill.slice(skill.indexOf('6. **REVIEW'), skill.indexOf('7. **HANDOFF'));
    expect(step6).toContain('Each section the request names is there, in its order');
    expect(step6).toContain('Would this outline fit any other request?');
    const step7 = skill.slice(skill.indexOf('7. **HANDOFF'), skill.indexOf('**Invented facts.**'));
    expect(step7).toContain('what you added to the request and what you cut');
  });

  it('outline.md teaches order, placement, and how to improve on the request', () => {
    for (const h of [
      '## What the request fixes, and what you decide',
      '## Build the outline in five moves',
      '## Logic — the order of the sections',
      '## Position — where each thing sits',
      '## Make it better than the request',
      '## How the doc ends',
    ]) {
      expect(outline, h).toContain(h);
    }
    expect(outline).toContain('The order that the request gives wins');
    expect(outline).toContain('Order is the one position you set');
    expect(outline).toContain('Never add a section because documents of this kind usually have one');
  });

  it('carries the rules the 2026-12-02 eval showed were missing', () => {
    // One diagram with no `meta` rendered as "Untitled"; a named section lost
    // its name to a claim; "(assumed)" sat on arrow labels; a heading said
    // "six calls" over four; open decisions hid in a collapsed faq.
    expect(outline).toContain('a `meta` block with a `title`');
    expect(outline).toContain("under the\n  request's own words");
    expect(outline).toContain('Never put it in a node name, an arrow label, or a\n  heading');
    expect(outline).toContain('equals the number in the block\n  under it');
    expect(outline).toContain('never end a doc on one');
    expect(skill).toContain('write only `meta` and that block: no heading, no prose');
  });

  it('outline.md holds no outline to copy: no typed block, no section per kind of doc', () => {
    // Finished YAML documents, then per-kind recipes, were both filled in as
    // templates. A fenced block or a "## Runbook" section brings that back.
    expect(outline).not.toMatch(/^\s*(```|~~~)/m);
    const headings = [...outline.matchAll(/^## (.+)$/gm)].map((m) => m[1] ?? '');
    for (const kind of ['ADR', 'Runbook', 'Design doc', 'Postmortem', 'Incident', 'API reference', 'Backend architecture']) {
      expect(headings.some((h) => h.toLowerCase().startsWith(kind.toLowerCase())), kind).toBe(false);
    }
  });

  it('every block outline.md names is a real block type', () => {
    const known = new Set<string>(BLOCK_TYPES);
    // Field names the file cites beside the block names.
    const notBlocks = new Set(['meta', 'col', 'row', 'tone', 'title', 'subtitle', 'note']);
    for (const m of outline.matchAll(/`([a-z0-9]+)`/g)) {
      const name = m[1] ?? '';
      if (notBlocks.has(name) && !known.has(name)) continue;
      expect(known.has(name), `\`${name}\` in outline.md`).toBe(true);
    }
  });

  it('no skill file points at a recipe, a derivation, or a document template', () => {
    for (const f of walkMd(SKILL_DIR)) {
      const md = readFileSync(f, 'utf8');
      expect(md, f).not.toContain('recipes.md');
      expect(md, f).not.toContain('derivations/');
      expect(md, f).not.toContain('chiltepin new');
      expect(md, f).not.toContain('W_TEMPLATE_ECHO');
    }
    expect(existsSync(join(SKILL_DIR, 'reference/recipes.md'))).toBe(false);
    expect(existsSync(join(SKILL_DIR, 'reference/derivations'))).toBe(false);
  });

  it('intake asks for the facts a question needs, not for a checklist per kind of doc', () => {
    const intake = read('reference/intake.md');
    expect(intake).toContain('## The facts each question needs');
    expect(intake).toContain('names a reader, never a checklist to complete');
    const headings = [...intake.matchAll(/^## (.+)$/gm)].map((m) => m[1] ?? '');
    for (const kind of ['ADR', 'Runbook', 'Roadmap', 'Deck', 'Data model', 'System design', 'Agent system']) {
      expect(headings, kind).not.toContain(kind);
    }
  });

  it('a heading is never a slot name, and the tag never sets the outline', () => {
    const writing = read('reference/writing.md');
    expect(writing).toContain('Never use a slot name as a heading');
    expect(writing).toContain('It never sets the outline');
  });

  it('the system-design steps are the order of reasoning, not the sections of the doc', () => {
    const sd = read('reference/system-design.md');
    expect(sd).toContain('They are not the\nsections of the doc');
    expect(sd).toContain('gets no section and no block');
  });
});

describe('the Focus table (kit.md)', () => {
  /** True when the schema has an `accent` enum of the legacy colour names, anywhere. */
  function hasAccentEnum(node: FieldNode, name = ''): boolean {
    if (node.kind === 'enum') return name === 'accent' && node.options.includes('red') && node.options.includes('navy');
    if (node.kind === 'object') return node.fields.some((f) => hasAccentEnum(f.node, f.name));
    if (node.kind === 'array') return hasAccentEnum(node.element, name);
    if (node.kind === 'union') return node.arms.some((a) => hasAccentEnum(a, name));
    return false;
  }

  it('names every block that takes an accent, and says it marks one focus', () => {
    const kit = read('reference/kit.md');
    const table = kit.slice(kit.indexOf('## Focus'), kit.indexOf('## Composing AI systems'));
    expect(table).toContain('`accent` is not a colour');
    for (const t of BLOCK_TYPES) {
      if (!hasAccentEnum(describeBlockSchema(t))) continue;
      expect(table, `Focus table row for ${t}`).toContain(`\`${t}\``);
    }
  });

  it('keeps a `no` on the normal path as a plain edge', () => {
    expect(read('reference/kit.md')).toContain('A `no` on the normal path stays `->`');
  });

  it('splits at a hand-off, never inside a loop', () => {
    expect(read('reference/kit.md')).toContain('Split a flow at a hand-off, never inside a loop');
  });
});
