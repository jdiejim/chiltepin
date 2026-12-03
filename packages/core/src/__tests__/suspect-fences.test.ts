/**
 * `W_SUSPECT_BLOCK` (`detectSuspectFences`): a fence tag that is a block type
 * written wrong warns; a code-language tag never does. The check once used a
 * fixed edit distance of 2, and `ts`, `js`, `py`, `sql` and `yaml` all sit
 * within 2 of a short block name (`c4`, `slo`, `uml`).
 */

import { describe, expect, it } from 'vitest';
import { parseDocument } from '../parser.js';
import { validateDocument } from '../validate.js';

const fence = (tag: string) => '```' + tag + '\nx\n```\n';
const suspects = (tags: readonly string[]) =>
  parseDocument(tags.map(fence).join('\n'), 't').suspectFences ?? [];

describe('a code fence is not a suspect block', () => {
  const LANGUAGES = [
    'ts', 'tsx', 'js', 'jsx', 'json', 'yaml', 'yml', 'toml', 'html', 'css', 'scss', 'sql', 'sh', 'bash',
    'zsh', 'shell', 'console', 'python', 'py', 'go', 'rust', 'java', 'kotlin', 'swift', 'c', 'cpp', 'cs',
    'csharp', 'php', 'ruby', 'rb', 'dart', 'graphql', 'proto', 'protobuf', 'xml', 'md', 'markdown', 'mdx',
    'text', 'txt', 'plain', 'plaintext', 'none', 'dockerfile', 'makefile', 'ini', 'env', 'hcl',
    'terraform', 'tf', 'nginx', 'http', 'curl', 'lisp', 'sol', 'stata', 'erb', 'pug', 'scala', 'perl',
  ];

  it.each(LANGUAGES)('```%s draws no warning', (lang) => {
    expect(suspects([lang])).toEqual([]);
  });

  it('reads the language name in any case', () => {
    expect(suspects(['SQL', 'Yaml', 'TS'])).toEqual([]);
  });

  it('validateDocument stays silent on a doc of plain code fences', () => {
    const md = 'Some code:\n\n' + ['ts', 'sql', 'yaml'].map(fence).join('\n');
    const diags = validateDocument(parseDocument(md, 't'), 't.md');
    expect(diags.filter((d) => d.code === 'W_SUSPECT_BLOCK')).toEqual([]);
  });

  it('a short tag that names no language is too far from every type to guess', () => {
    // Two letters are within two edits of `c4` by chance.
    expect(suspects(['zz', 'qq', 'abc'])).toEqual([]);
  });
});

describe('a block type written wrong still warns', () => {
  it.each([
    ['sequnce', 'sequence'],
    ['calout', 'callout'],
    ['flwo', 'flow'],
    ['tabel', 'table'],
    ['tble', 'table'],
    ['timline', 'timeline'],
    ['kanbna', 'kanban'],
    ['glosary', 'glossary'],
    ['infr', 'infra'],
  ])('```%s suggests %s', (tag, suggestion) => {
    expect(suspects([tag])).toEqual([{ line: 1, tag, suggestion }]);
  });

  it('a type in the wrong case warns at any length', () => {
    expect(suspects(['Table', 'ERD', 'C4']).map((s) => s.suggestion)).toEqual(['table', 'erd', 'c4']);
  });

  it('validateDocument reports the typo with its line and the fix', () => {
    const diags = validateDocument(parseDocument('Intro\n\n' + fence('flwo'), 't'), 't.md');
    const d = diags.find((x) => x.code === 'W_SUSPECT_BLOCK');
    expect(d).toMatchObject({ line: 3, value: 'flwo', suggestions: ['flow'] });
  });
});
