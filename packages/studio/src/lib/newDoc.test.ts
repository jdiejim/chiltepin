/**
 * The pure half of "+ New doc": the typed name → a slug, whether it can be
 * created, the cover it starts from, and where the editor lands.
 */

import { describe, expect, it } from 'vitest';
import { parseDocument, validateDocument } from 'chiltepin-core';
import { cleanSlug, firstContentIndex, newDocSource, slugProblem } from './newDoc.js';

describe('cleanSlug', () => {
  it('drops `.md`, stray slashes, and outer space', () => {
    expect(cleanSlug('  guides/onboarding.md  ')).toBe('guides/onboarding');
    expect(cleanSlug('/guides//onboarding/')).toBe('guides/onboarding');
    expect(cleanSlug('notes.MD')).toBe('notes');
  });

  it('turns spaces into dashes and `\\` into `/`, and keeps the case', () => {
    expect(cleanSlug('Guides / Getting started')).toBe('Guides/Getting-started');
    expect(cleanSlug('api\\orders')).toBe('api/orders');
  });

  it('is empty for nothing', () => {
    expect(cleanSlug('')).toBe('');
    expect(cleanSlug('  /  ')).toBe('');
  });
});

describe('slugProblem', () => {
  const existing = ['guide', 'api/Orders'];

  it('accepts a plain name, a nested one, and non-ASCII letters', () => {
    expect(slugProblem('onboarding', existing)).toBeNull();
    expect(slugProblem('decisions/2026-01-queue', existing)).toBeNull();
    expect(slugProblem('guías/instalación', existing)).toBeNull();
    expect(slugProblem('v1.2_notes', existing)).toBeNull();
  });

  it('asks for a name', () => {
    expect(slugProblem('', existing)).toBe('Give the doc a name.');
  });

  it('refuses a segment a file name or a `doc#id` reference cannot hold', () => {
    for (const bad of ['..', 'a/../b', '.hidden', 'a#b', 'what?', 'a:b', 'x*y', '-lead']) {
      expect(slugProblem(bad, existing), bad).toMatch(/cannot be a file name/);
    }
  });

  it('refuses a name a doc already has, whatever the case', () => {
    expect(slugProblem('guide', existing)).toBe('A doc named “guide” already exists.');
    expect(slugProblem('API/orders', existing)).toBe('A doc named “api/Orders” already exists.');
  });
});

describe('newDocSource', () => {
  it('is a cover with a title from the last segment', () => {
    const source = newDocSource('guides/getting-started');
    expect(source).toContain('title: "Getting started"');
    expect(source.startsWith('```meta\n')).toBe(true);
  });

  it('stays valid for a name bare YAML reads as a number, a boolean, or null', () => {
    for (const slug of ['2026', 'true', 'null', 'no', '1.0', 'notes/007']) {
      const doc = parseDocument(newDocSource(slug), slug);
      const errors = validateDocument(doc, `${slug}.md`).filter((d) => d.level === 'error');
      expect(errors, slug).toEqual([]);
      expect(typeof doc.meta?.title, slug).toBe('string');
    }
  });
});

describe('firstContentIndex', () => {
  it('is the cover (0) for a blank doc', () => {
    expect(firstContentIndex(newDocSource('x'), 'x')).toBe(0);
    expect(firstContentIndex('just prose\n', 'x')).toBe(0);
  });

  it('is the first typed, non-meta block when the source has one', () => {
    const source = '```meta\ntitle: T\n```\n\n## Routes\n\n```table\ncolumns: [A]\nrows:\n  - [x]\n```\n';
    const i = firstContentIndex(source, 'x');
    expect(parseDocument(source, 'x').segments[i]?.kind).toBe('table');
  });
});
