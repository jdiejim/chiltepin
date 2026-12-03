/**
 * Creating a doc — the pure half of the "+ New doc" flow: the name the
 * author typed → a slug, whether that slug can be created, the cover a new
 * doc starts from, and where the editor lands.
 *
 * A new doc is a cover and nothing else. Studio ships no whole-document
 * templates: a doc takes its outline from the facts it has to carry, and a
 * pre-built ADR or runbook hands the author another system's sections.
 */

import { parseDocument } from 'chiltepin-core';

/**
 * The slug for what the author typed: the path under the docs dir, without
 * `.md`. Spaces become dashes, `\` becomes `/`, and stray slashes go — so
 * "Guides / Getting started.md" is `Guides/Getting-started`. Case is kept:
 * the file name is the author's.
 */
export function cleanSlug(raw: string): string {
  return raw
    .replace(/\\/g, '/')
    .split('/')
    .map((part) => part.trim().replace(/\s+/g, '-'))
    .filter((part) => part !== '')
    .join('/')
    .replace(/\.md$/i, '');
}

/** One path segment: a letter or digit first, then letters, digits, `.`, `_`, `-`. */
const SEGMENT = /^[\p{L}\p{N}][\p{L}\p{N}._-]*$/u;

/**
 * Why `slug` (already through {@link cleanSlug}) cannot be created, in words
 * for the dialog — or `null` when it can. `existing` is the open project's
 * slugs; a doc is a file, so the clash check ignores case (macOS and Windows
 * file systems do).
 */
export function slugProblem(slug: string, existing: readonly string[]): string | null {
  if (slug === '') return 'Give the doc a name.';
  for (const part of slug.split('/')) {
    if (!SEGMENT.test(part)) {
      return `“${part}” cannot be a file name. Use letters, digits, “-”, “_” and “.”, with “/” between folders.`;
    }
  }
  const lower = slug.toLowerCase();
  const clash = existing.find((s) => s.toLowerCase() === lower);
  if (clash !== undefined) return `A doc named “${clash}” already exists.`;
  return null;
}

/** The title a slug suggests: its last segment, dashes as spaces, capitalised. */
function titleFromSlug(slug: string): string {
  return (slug.split('/').pop() ?? slug)
    .replace(/[-_]+/g, ' ')
    .replace(/^\p{L}/u, (c) => c.toUpperCase());
}

/**
 * The source a new doc starts from: the cover, with a title from the slug.
 * The title is quoted — a slug may hold a digit-only or `yes`-like name that
 * bare YAML reads as a number or a boolean.
 */
export function newDocSource(slug: string): string {
  return `\`\`\`meta\ntitle: ${JSON.stringify(titleFromSlug(slug))}\nsubtitle: One-line description.\ntag: DRAFT\n\`\`\`\n`;
}

/**
 * The segment index a just-created doc opens its Edit Sheet on: the first
 * content block (first typed, non-meta segment) when the source has one — an
 * imported doc — or the cover (0) for a blank doc.
 */
export function firstContentIndex(source: string, slug: string): number {
  const doc = parseDocument(source, slug);
  const i = doc.segments.findIndex((s) => s.kind !== 'markdown' && s.kind !== 'meta');
  return i >= 0 ? i : 0;
}
