/**
 * Fences as the splitter reads them (`splitter.ts` › `fenceRegions`).
 *
 * A typed fence shown as an example inside a plain Markdown fence is code.
 * It was once extracted as a live block: its body was validated, its `id`
 * collided with the real block, and the closing marker left behind hid the
 * headings after it. Every consumer of the segments has to agree with the
 * one reading, so this file checks them together.
 */

import { describe, expect, it } from 'vitest';
import { lintDensity } from '../density.js';
import { replaceBlockBody, segmentSpan } from '../edit.js';
import { lintInline } from '../inlineLint.js';
import { lintDocument } from '../lintDocument.js';
import { docAnchors, lintLocalLinks } from '../links.js';
import { parseDocument } from '../parser.js';
import { lintProse } from '../prose/lint.js';
import { resolveRefs } from '../resolve.js';
import { splitMarkdown } from '../splitter.js';
import { validateDocument } from '../validate.js';

const F = '```';
const F4 = '````';

/** An example callout (invalid on purpose, same id as the real one) inside `open` … `close`. */
const example = (open: string, close: string): string =>
  `## Syntax\n\n${open}\n${F}callout\nid: intro\ntone: loud\n${F}\n${close}\n\n` +
  `## Next section\n\nText.\n\n${F}callout\nid: intro\nbody: "Jump to [next](#next-section)."\n${F}\n`;

const kinds = (md: string) => splitMarkdown(md).map((s) => `${s.kind}@${String(s.line)}`);

describe('a typed fence inside a plain Markdown fence stays prose', () => {
  it.each([
    ['a longer backtick fence', `${F4}md`, F4],
    ['a tilde fence', '~~~md', '~~~'],
    ['a bare longer fence', F4, F4],
    ['a fence closed by a longer marker', `${F4}md`, '`````'],
    ['a fence indented by up to three spaces', `   ${F4}md`, `  ${F4}`],
  ])('%s', (_name, open, close) => {
    expect(kinds(example(open, close))).toEqual(['markdown@1', 'callout@14']);
  });

  it('keeps the example text, markers included, in the prose run', () => {
    const [prose] = splitMarkdown(example(`${F4}md`, F4));
    expect(prose).toMatchObject({ kind: 'markdown', line: 1 });
    expect(prose?.kind === 'markdown' ? prose.text : '').toContain(`${F4}md\n${F}callout\nid: intro\ntone: loud\n${F}\n${F4}`);
  });

  it('a three-backtick example closes on the first bare marker, as Markdown reads it', () => {
    // ```md … ```callout … ``` : the typed opener is content, the bare line closes.
    const md = `${F}md\n${F}callout\nbody: example\n${F}\n\n${F}callout\nbody: real\n${F}\n`;
    expect(kinds(md)).toEqual(['markdown@1', 'callout@6']);
  });

  it('a plain code fence that holds a block tag line is code', () => {
    const md = `${F}ts\nconst a = 1;\n${F}callout\nconst b = 2;\n${F}\n`;
    expect(kinds(md)).toEqual(['markdown@1']);
  });

  it('a Mermaid grammar outside the subset is a plain fence too', () => {
    const md = `${F}mermaid\ngantt\n  title Plan\n${F}\n\n${F}callout\nbody: real\n${F}\n`;
    expect(kinds(md)).toEqual(['markdown@1', 'callout@6']);
  });

  it('a marker with no closer opens nothing: the blocks after it stay blocks', () => {
    const md = `Text\n\n${F4}md\n\n${F}callout\nbody: one\n${F}\n\n${F}table\nrows: []\n${F}\n`;
    expect(kinds(md)).toEqual(['markdown@1', 'callout@5', 'table@9']);
  });

  it('typed fences outside any plain fence split as before', () => {
    const md = `Intro\n\n${F}ts\nconst a = 1;\n${F}\n\n${F}callout\nbody: x\n${F}\n\nOutro\n`;
    expect(kinds(md)).toEqual(['markdown@1', 'callout@7', 'markdown@10']);
  });
});

describe('every consumer agrees with that reading', () => {
  const md = example(`${F4}md`, F4);
  const doc = parseDocument(md, 'guide');

  it('validation and id resolution do not read the example', () => {
    expect(validateDocument(doc, 'guide.md')).toEqual([]);
    expect(resolveRefs([{ doc, file: 'guide.md' }]).diagnostics).toEqual([]);
  });

  it('the heading after the example keeps its anchor, so a link to it resolves', () => {
    expect([...docAnchors(doc)]).toEqual(expect.arrayContaining(['syntax', 'next-section', 'intro']));
    expect(lintLocalLinks(doc, 'guide.md')).toEqual([]);
  });

  it('the whole-document lint reports nothing for the example', () => {
    const codes = lintDocument(doc, 'guide.md').map((d) => d.code);
    expect(codes).not.toContain('E_SCHEMA');
    expect(codes).not.toContain('E_DANGLING_LINK');
    expect(codes).not.toContain('W_SUSPECT_BLOCK');
  });

  it('a typo inside the example is example text, not a suspect fence', () => {
    const typo = `${F4}md\n${F}sequnce\nactors: []\n${F}\n${F4}\n`;
    expect(parseDocument(typo, 't').suspectFences).toBeUndefined();
    // The same tag on a fence of its own still warns.
    expect(parseDocument(`${F}sequnce\nactors: []\n${F}\n`, 't').suspectFences).toEqual([
      { line: 1, tag: 'sequnce', suggestion: 'sequence' },
    ]);
  });

  it('the inline and prose lints still skip the example', () => {
    const noisy =
      `${F4}md\n${F}callout\nbody: "Unknown :nope-icon: and [x]{.sparkly}"\n${F}\n${F4}\n\n` +
      `${F}callout\nbody: "A real :nope-icon: here"\n${F}\n`;
    const d = parseDocument(noisy, 't');
    const inline = lintInline(d, 't.md');
    expect(inline.map((x) => x.line)).toEqual([8]);
    expect(lintProse(d, 't.md')).toEqual([]);
  });

  it('the density budget counts only the real block', () => {
    const rows = Array.from({ length: 30 }, (_, i) => `  - n${String(i)}: Node ${String(i)}`).join('\n');
    const big = `${F}flow\nnodes:\n${rows}\n${F}`;
    const d = parseDocument(`${F4}md\n${big}\n${F4}\n\n${big}\n`, 't');
    expect(lintDensity(d, 't.md').map((x) => x.code)).toEqual(['W_DENSE_BLOCK']);
  });

  it('the edit ops address the real block by its own lines', () => {
    const real = doc.segments[1];
    expect(real?.kind).toBe('callout');
    if (real === undefined) return;
    expect(segmentSpan(md, real)).toEqual({ startLine: 14, endLine: 17 });
    const edited = replaceBlockBody(md, doc, 1, 'body: changed');
    expect(edited).toContain(`${F4}md\n${F}callout\nid: intro\ntone: loud\n${F}\n${F4}`);
    expect(edited.endsWith(`${F}callout\nbody: changed\n${F}\n`)).toBe(true);
  });
});

describe('a leading byte-order mark', () => {
  const md = `\uFEFF${F}meta\ntitle: Doc\n${F}\n\nHello.\n`;

  it('does not hide the first fence', () => {
    expect(kinds(md)).toEqual(['meta@1', 'markdown@4']);
    expect(parseDocument(md, 't').meta).toEqual({ title: 'Doc' });
  });

  it('does not reach the prose text', () => {
    const [first] = splitMarkdown('\uFEFFHello.\n');
    expect(first).toEqual({ kind: 'markdown', text: 'Hello.\n', line: 1 });
  });

  it('does not make a typo of the first fence invisible', () => {
    expect(parseDocument(`\uFEFF${F}calout\nbody: x\n${F}\n`, 't').suspectFences).toEqual([
      { line: 1, tag: 'calout', suggestion: 'callout' },
    ]);
  });
});
