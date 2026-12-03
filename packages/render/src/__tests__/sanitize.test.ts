import { parse } from 'node-html-parser';
import { describe, expect, it } from 'vitest';
import { parseDocument } from 'chiltepin-core';
import { safeColor, safeUrl } from '../sanitize.js';
import { renderInlineMd, renderProse } from '../markdown.js';
import { renderDocument } from '../document.js';
import { renderStats } from '../blocks/stats.js';
import { renderBlock } from '../blocks/blockGraph.js';

describe('safeColor', () => {
  it('passes through hex, rgb, hsl, and named colours', () => {
    expect(safeColor('#0e54a1', '#000')).toBe('#0e54a1');
    expect(safeColor('#fff', '#000')).toBe('#fff');
    expect(safeColor('#0e54a1ff', '#000')).toBe('#0e54a1ff');
    expect(safeColor('rgb(14, 84, 161)', '#000')).toBe('rgb(14, 84, 161)');
    expect(safeColor('rgba(0,0,0,0.5)', '#000')).toBe('rgba(0,0,0,0.5)');
    expect(safeColor('hsl(210, 84%, 34%)', '#000')).toBe('hsl(210, 84%, 34%)');
    expect(safeColor('rebeccapurple', '#000')).toBe('rebeccapurple');
    expect(safeColor('transparent', '#000')).toBe('transparent');
  });

  it('rejects attribute-breakout payloads', () => {
    expect(safeColor('#fff" onload="alert(1)', '#000')).toBe('#000');
    expect(safeColor('red;background:url(x)', '#000')).toBe('#000');
    expect(safeColor('"><script>alert(1)</script>', '#000')).toBe('#000');
    expect(safeColor('url(javascript:alert(1))', '#000')).toBe('#000');
    expect(safeColor('', '#000')).toBe('#000');
    expect(safeColor(undefined, '#000')).toBe('#000');
  });
});

describe('safeUrl', () => {
  it('passes through safe schemes + relative + fragments', () => {
    expect(safeUrl('https://example.com')).toBe('https://example.com');
    expect(safeUrl('/docs/x')).toBe('/docs/x');
    expect(safeUrl('#section')).toBe('#section');
    expect(safeUrl('mailto:x@y.com')).toBe('mailto:x@y.com');
  });

  it('neutralises script-bearing schemes', () => {
    expect(safeUrl('javascript:alert(1)')).toBe('#');
    expect(safeUrl('  JaVaScRiPt:alert(1)')).toBe('#');
    expect(safeUrl('data:text/html,<script>alert(1)</script>')).toBe('#');
    expect(safeUrl('vbscript:msgbox(1)')).toBe('#');
  });
});

describe('markdown hardening (XSS)', () => {
  it('escapes raw block + inline HTML instead of passing it through', () => {
    const html = renderProse('Hello <img src=x onerror=alert(1)> and <script>alert(1)</script>');
    expect(html).not.toContain('<img');
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;img');
    expect(html).toContain('&lt;script&gt;');
  });

  it('still renders legitimate markdown', () => {
    const html = renderProse('**bold** `code` [link](https://example.com)');
    expect(html).toContain('<strong>bold</strong>');
    expect(html).toContain('<code>code</code>');
    expect(html).toContain('href="https://example.com"');
  });

  it('rewrites javascript: and data: link hrefs to #', () => {
    const a = renderProse('[click](javascript:alert(1))');
    expect(a).toContain('href="#"');
    expect(a).not.toContain('javascript:');
    const b = renderProse('[x](data:text/html,<script>alert(1)</script>)');
    expect(b).not.toContain('data:text/html');
  });
});

describe('safeUrl reads a scheme the way a browser does', () => {
  it('rejects a scheme spelled with character references', () => {
    expect(safeUrl('&#106;avascript:alert(1)')).toBe('#');
    expect(safeUrl('&#x6A;avascript&colon;alert(1)')).toBe('#');
    expect(safeUrl('&#106avascript:alert(1)')).toBe('#');
    expect(safeUrl('java&Tab;script:alert(1)')).toBe('#');
    expect(safeUrl('java&NewLine;script:alert(1)')).toBe('#');
  });

  it('rejects a scheme with a tab, a line break or a control character in it', () => {
    expect(safeUrl('java\tscript:alert(1)')).toBe('#');
    expect(safeUrl('java\nscript:alert(1)')).toBe('#');
    expect(safeUrl('\u0001javascript:alert(1)')).toBe('#');
    expect(safeUrl('jav\u0000ascript:alert(1)')).toBe('#');
    expect(safeUrl(' \tdata:text/html,x')).toBe('#');
  });

  it('keeps a safe URL that only mentions a scheme word', () => {
    expect(safeUrl('https://example.com/javascript:void')).toBe('https://example.com/javascript:void');
    expect(safeUrl('/docs?q=a&b=data:x')).toBe('/docs?q=a&b=data:x');
    expect(safeUrl('#data:1')).toBe('#data:1');
  });
});

/** Every attribute name of every element in `html`, as an HTML parser reads them. */
function attrNames(html: string): string[] {
  return parse(html)
    .querySelectorAll('*')
    .flatMap((el) => Object.keys(el.attributes));
}

describe('link and image targets (XSS)', () => {
  const BREAKOUTS = [
    '[x](<foo" onmouseover="alert(1)>)',
    '[x](foo"onmouseover="alert(1))',
    '![alt](<x" onerror="alert(1)>)',
    'https://a.b/"onmouseover="alert(1)',
    'www.a.b/"onmouseover="alert(1)',
    '[x]: <foo" onmouseover="alert(1)>\n\n[x]',
    '## Head [l](<u" onmouseover="alert(1)>)',
  ];

  it('a quote in a target never opens a second attribute, in prose or an inline field', () => {
    for (const md of BREAKOUTS) {
      for (const html of [renderProse(md), renderInlineMd(md)]) {
        const names = attrNames(html);
        expect(names.filter((n) => !['href', 'src', 'alt', 'class', 'id', 'aria-label'].includes(n)), md).toEqual([]);
      }
    }
    expect(renderProse('[x](<foo" onmouseover="alert(1)>)')).toContain('<a href="foo&quot; onmouseover=&quot;alert(1)">x</a>');
    expect(renderInlineMd('![alt](<x" onerror="alert(1)>)')).toBe('<img src="x&quot; onerror=&quot;alert(1)" alt="alt">');
  });

  it('a scheme hidden by a character reference, a tab or a control character becomes #', () => {
    for (const md of [
      '[x](&#106;avascript:alert(1))',
      '[x](&#x6A;avascript&colon;alert(1))',
      '[x](java&#x09;script:alert(1))',
      '[x](<java\tscript:alert(1)>)',
      '[x](<\u0001javascript:alert(1)>)',
      '![x](&#100;ata:text/html,x)',
      '<javascript:alert(1)>',
    ]) {
      for (const html of [renderProse(md), renderInlineMd(md)]) {
        expect(html, md).toMatch(/(href|src)="#"/);
        expect(html.toLowerCase(), md).not.toMatch(/(href|src)="[^"]*script:/);
        expect(html, md).not.toMatch(/(href|src)="[^"]*&#/);
      }
    }
  });

  it('writes one escaped ampersand, whatever the author typed', () => {
    expect(renderInlineMd('[a](https://a.b?x=1&y=2)')).toBe('<a href="https://a.b?x=1&amp;y=2">a</a>');
    expect(renderInlineMd('[a](https://a.b?x=1&amp;y=2)')).toBe('<a href="https://a.b?x=1&amp;y=2">a</a>');
    expect(renderInlineMd('<https://a.b?x=1&y=2>')).toContain('href="https://a.b?x=1&amp;y=2"');
    expect(renderInlineMd('https://a.b/?x=1&y=2')).toContain('href="https://a.b/?x=1&amp;y=2"');
  });

  it('leaves ordinary links and images as they were', () => {
    expect(renderInlineMd('[docs](/guide/start#install)')).toBe('<a href="/guide/start#install">docs</a>');
    expect(renderInlineMd('![logo](img/logo.png "The logo")')).toBe('<img src="img/logo.png" alt="logo" title="The logo">');
    expect(renderInlineMd('<mailto:a@b.co>')).toContain('href="mailto:a@b.co"');
  });
});

describe('block renderers reject malicious colours', () => {
  it('stats accent breakout is dropped to the default', () => {
    const html = renderStats({
      stats: [{ value: '1', label: 'x', accent: '#fff" onload="alert(1)' }],
    });
    expect(html).not.toContain('onload=');
    expect(html).toContain('border-top-color:var(--accent)');
  });

  it('block group colour breakout is dropped to the default', () => {
    const html = renderBlock({
      groups: [{ col: 1, row: 1, label: 'G', color: '#fff" onload="alert(1)' }],
      nodes: [{ id: 'a', col: 1, row: 1, name: 'A' }],
    });
    expect(html).not.toContain('onload=');
  });
});

describe('renderDocument end-to-end XSS', () => {
  it('a hostile document produces no executable sinks', () => {
    const md = [
      '```meta',
      'title: Pwn',
      '```',
      '',
      'Prose with <img src=x onerror=alert(1)> and [js](javascript:alert(1)).',
      '',
      '```stats',
      'stats:',
      '  - { value: "1", label: x, accent: \'#fff" onload="alert(1)\' }',
      '```',
    ].join('\n');
    const html = renderDocument(parseDocument(md, 'pwn'));
    // No live executable sinks: no unescaped <img>/<script> tags, no
    // javascript:/on*= inside an actual attribute. (Escaped text like
    // `&lt;img onerror=…&gt;` is inert and allowed.)
    expect(html).not.toContain('<img');
    expect(html).not.toContain('<script');
    expect(html).not.toContain('href="javascript:');
    expect(html).not.toMatch(/<[a-z]+[^>]*\son\w+=/i);
  });
});
