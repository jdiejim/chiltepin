/**
 * The deck splits a lone tall code slide into two columns. The cut must fall
 * between two line spans: every line is one `<span class="cl">…\n</span>`,
 * so a cut at the line break tore a span and the deck never split anything.
 */

import { parse } from 'node-html-parser';
import { describe, expect, it } from 'vitest';
import { parseDocument } from 'chiltepin-core';
import { renderCode } from '../blocks/code.js';
import { splitCodeColumns, toSlides } from '../deck.js';

/** A snippet of `n` lines; line 5 holds a comment that runs over three lines. */
function snippet(n: number): string {
  return Array.from({ length: n }, (_, i) => (i === 4 ? '/* a comment' : i === 5 ? '   over three' : i === 6 ? '   lines */' : `const v${i + 1} = compute(${i + 1}); // line ${i + 1}`)).join('\n');
}

/** The inner HTML of the snippet's `<pre>`, as the deck script reads it. */
function preOf(n: number, opts: { lines?: boolean; highlight?: string } = {}): string {
  const html = renderCode({ code: snippet(n), lang: 'ts', ...opts });
  return /<pre[^>]*>([\s\S]*)<\/pre>/.exec(html)?.[1] ?? '';
}

const spans = (s: string): number => (s.match(/<span/g) ?? []).length - (s.match(/<\/span/g) ?? []).length;

describe('deck: a tall code slide splits into two columns', () => {
  it('cuts a 30-line snippet into two halves of whole lines', () => {
    const html = preOf(30);
    const cut = splitCodeColumns(html, 17);
    expect(cut).toBeDefined();
    expect(cut?.lines).toBe(15);
    expect(cut?.first.concat(cut.second)).toBe(html);
    for (const half of [cut?.first ?? 'x', cut?.second ?? 'x']) {
      expect(spans(half)).toBe(0);
      expect(parse(half).querySelectorAll('.cl')).toHaveLength(15);
      expect(half.startsWith('<span class="cl')).toBe(true);
      expect(half.endsWith('\n</span>')).toBe(true);
    }
    // No line is lost and none is repeated.
    const text = parse(`${cut?.first ?? ''}${cut?.second ?? ''}`).text;
    expect(text).toBe(`${snippet(30)}\n`);
  });

  it('puts the odd line in the first column, and keeps highlighted lines whole', () => {
    const cut = splitCodeColumns(preOf(31, { highlight: '16' }), 17);
    expect(cut?.lines).toBe(16);
    expect(parse(cut?.first ?? '').querySelectorAll('.cl.cl-hl')).toHaveLength(1);
    expect(parse(cut?.second ?? '').querySelectorAll('.cl')).toHaveLength(15);
  });

  it('leaves a short snippet, and markup that is not line spans, alone', () => {
    expect(splitCodeColumns(preOf(16), 17)).toBeUndefined();
    expect(splitCodeColumns(Array.from({ length: 30 }, (_, i) => `line ${i}`).join('\n'), 17)).toBeUndefined();
    expect(splitCodeColumns('', 17)).toBeUndefined();
  });

  it('the deck script carries the splitter and uses it', () => {
    const md = ['```meta', 'title: Deck', '```', '', '## Code', '', '```code', 'lang: ts', 'code: |', ...snippet(30).split('\n').map((l) => `  ${l}`), '```'].join('\n');
    const deck = toSlides(parseDocument(md, 'deck'));
    const script = /<script>([\s\S]*)<\/script>/.exec(deck)?.[1] ?? '';
    expect(script).toContain('var cut=splitCode(pre.innerHTML,17);');
    expect(script).not.toContain("pre.innerHTML.split('\\n')");
    // The embedded source is the tested function, and the script still parses.
    const embedded = /var splitCode=([\s\S]*?);\n {2}\[\]\.slice/.exec(script)?.[1] ?? '';
    const run = new Function(`return (${embedded});`)() as typeof splitCodeColumns;
    const pre = /<pre data-bp="code">([\s\S]*?)<\/pre>/.exec(deck)?.[1] ?? '';
    expect(run(pre, 17)).toEqual(splitCodeColumns(pre, 17));
    expect(run(pre, 17)?.lines).toBe(15);
    expect(() => new Function(script)).not.toThrow();
  });
});
