/**
 * Who the studio file bridge answers, and where a slug may lead.
 *
 * The server binds 127.0.0.1, which stops other machines. These rules stop a
 * web page in the user's own browser:
 *
 * - The `Host` header must name this machine: `localhost`, a `.localhost`
 *   name, or an IP literal. A DNS-rebinding page arrives under its own name.
 * - A write that carries an `Origin` must come from the studio's own page.
 * - A slug resolves inside the docs folder by its real path, so a symlink in
 *   the folder does not lead out of it.
 *
 * The same rules over HTTP, against the built binary, are in `studio.test.ts`.
 */

import { describe, expect, it } from 'vitest';
import { mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { isLocalHostHeader, isSameOrigin, resolveDocPath } from '../commands/studio.js';

describe('isLocalHostHeader', () => {
  it.each([
    'localhost',
    'localhost:4174',
    'LOCALHOST:4174',
    'app.localhost:4174',
    '127.0.0.1:4174',
    '127.0.0.1',
    '192.168.0.28:5174',
    '[::1]:4174',
    '[::1]',
    '[::ffff:127.0.0.1]:4174',
  ])('accepts %s', (host) => {
    expect(isLocalHostHeader(host)).toBe(true);
  });

  it.each([
    'evil.example',
    'evil.example:4174',
    'localhost.evil.example:4174',
    'notlocalhost:4174',
    '127.0.0.1.evil.example',
    '127.0.0.1.nip.io:4174',
    '999.1.1.1:4174',
    '[not-an-ip]:4174',
    '',
  ])('refuses %s', (host) => {
    expect(isLocalHostHeader(host)).toBe(false);
  });

  it('refuses a request with no Host header', () => {
    expect(isLocalHostHeader(undefined)).toBe(false);
  });
});

describe('isSameOrigin', () => {
  it('accepts the origin of the page the Host header names', () => {
    expect(isSameOrigin('http://localhost:4174', 'localhost:4174')).toBe(true);
    expect(isSameOrigin('http://LOCALHOST:4174', 'localhost:4174')).toBe(true);
    expect(isSameOrigin('http://[::1]:4174', '[::1]:4174')).toBe(true);
    expect(isSameOrigin('http://localhost', 'localhost')).toBe(true);
    // The Vite dev proxy forwards the page's own Host and Origin.
    expect(isSameOrigin('http://localhost:5174', 'localhost:5174')).toBe(true);
  });

  it('refuses another host, another port, and an opaque origin', () => {
    expect(isSameOrigin('https://evil.example', 'localhost:4174')).toBe(false);
    expect(isSameOrigin('http://localhost:9999', 'localhost:4174')).toBe(false);
    expect(isSameOrigin('http://127.0.0.1:4174', 'localhost:4174')).toBe(false);
    expect(isSameOrigin('null', 'localhost:4174')).toBe(false);
    expect(isSameOrigin('', 'localhost:4174')).toBe(false);
  });
});

describe('resolveDocPath', () => {
  /** A temp tree: `<base>/docs` (the docs folder) and `<base>/outside`. */
  function tree(): { base: string; docs: string; outside: string; cleanup: () => void } {
    const base = join(tmpdir(), `chiltepin-slug-${randomBytes(6).toString('hex')}`);
    const docs = join(base, 'docs');
    const outside = join(base, 'outside');
    mkdirSync(docs, { recursive: true });
    mkdirSync(outside, { recursive: true });
    return { base, docs, outside, cleanup: () => rmSync(base, { recursive: true, force: true }) };
  }

  it('resolves a plain and a nested slug, also for a file that does not exist yet', () => {
    const t = tree();
    try {
      expect(resolveDocPath(t.docs, 'a')).toEqual({ kind: 'ok', slug: 'a', abs: join(t.docs, 'a.md') });
      expect(resolveDocPath(t.docs, 'guides%2Fnew%2Fdeep')).toEqual({
        kind: 'ok',
        slug: 'guides/new/deep',
        abs: join(t.docs, 'guides', 'new', 'deep.md'),
      });
    } finally {
      t.cleanup();
    }
  });

  it('refuses .. segments', () => {
    const t = tree();
    try {
      expect(resolveDocPath(t.docs, '..%2Foutside%2Fsecret').kind).toBe('forbidden');
      expect(resolveDocPath(t.docs, '%E0%A4%A').kind).toBe('bad');
      expect(resolveDocPath(t.docs, '').kind).toBe('bad');
    } finally {
      t.cleanup();
    }
  });

  it('refuses a slug that goes through a symlinked folder to a place outside the docs folder', () => {
    const t = tree();
    try {
      writeFileSync(join(t.outside, 'secret.md'), 'secret\n');
      symlinkSync(t.outside, join(t.docs, 'link'));
      // A file that exists (a read) and one that does not (a write that would create it).
      expect(resolveDocPath(t.docs, 'link%2Fsecret').kind).toBe('forbidden');
      expect(resolveDocPath(t.docs, 'link%2Fplanted').kind).toBe('forbidden');
      expect(resolveDocPath(t.docs, 'link%2Fnew%2Fdeep').kind).toBe('forbidden');
    } finally {
      t.cleanup();
    }
  });

  it('refuses a symlinked file that points outside the docs folder', () => {
    const t = tree();
    try {
      writeFileSync(join(t.outside, 'secret.md'), 'secret\n');
      symlinkSync(join(t.outside, 'secret.md'), join(t.docs, 'alias.md'));
      expect(resolveDocPath(t.docs, 'alias').kind).toBe('forbidden');
    } finally {
      t.cleanup();
    }
  });

  it('allows a symlink that stays inside the docs folder, and a docs folder that is a symlink', () => {
    const t = tree();
    try {
      mkdirSync(join(t.docs, 'real'));
      writeFileSync(join(t.docs, 'real', 'a.md'), 'a\n');
      symlinkSync(join(t.docs, 'real'), join(t.docs, 'inner'));
      expect(resolveDocPath(t.docs, 'inner%2Fa').kind).toBe('ok');

      const linked = join(t.base, 'docs-link');
      symlinkSync(t.docs, linked);
      expect(resolveDocPath(linked, 'real%2Fa').kind).toBe('ok');
      expect(resolveDocPath(linked, 'new-doc').kind).toBe('ok');
    } finally {
      t.cleanup();
    }
  });
});
