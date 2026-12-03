/**
 * Output paths of the built site.
 *
 * - One output path, one page. `docs/index.md` needs `index.html`, which the
 *   site index owns; `foo.slides.md` needs the deck path of `foo.md`. The
 *   later page used to replace the earlier one with no word. Now the document
 *   that needs a taken path is left out, with an error that names both.
 * - An image the author wrote with percent-encoding (`my%20pic.png`) names
 *   the file `my pic.png`, and that file is the one to copy.
 */

import { describe, expect, it } from 'vitest';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { parseDocument } from 'chiltepin-core';
import { buildSite, type SiteDoc } from '../commands/site.js';
import { runCheck } from '../commands/check.js';
import { runBuild } from '../commands/build.js';

const siteDoc = (slug: string, title: string, body = ''): SiteDoc => ({
  slug,
  file: `docs/${slug}.md`,
  doc: parseDocument(`\`\`\`meta\ntitle: ${title}\n\`\`\`\n\n${body}`, slug),
});

describe('colliding output paths', () => {
  it('docs/index.md does not replace the site index: it is reported and left out', () => {
    const site = buildSite([siteDoc('guide', 'Guide'), siteDoc('index', 'Home page doc')]);

    const paths = site.pages.map((p) => p.path);
    expect(new Set(paths).size).toBe(paths.length);
    expect(paths).toEqual(['index.html', 'guide.html', 'guide.slides.html']);
    const index = site.pages.find((p) => p.path === 'index.html');
    expect(index?.title).toBe('Documentation');
    expect(index?.html).toContain('href="guide.html"');
    // The page that is not built is not linked from the index or the sidebar.
    expect(index?.html).not.toContain('Home page doc');

    const errors = site.diagnostics.filter((d) => d.code === 'E_PAGE_COLLISION');
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({ file: 'docs/index.md', level: 'error', value: 'index.html' });
    expect(errors[0]?.message).toContain('docs/index.md');
    expect(errors[0]?.message).toContain('the site index');
    expect(errors[0]?.message).toContain('index.html');
    expect(errors[0]?.hint).toContain('Rename docs/index.md.');
  });

  it('foo.slides.md does not replace the slide deck of foo.md', () => {
    const site = buildSite([siteDoc('foo', 'Foo'), siteDoc('foo.slides', 'Not a deck')]);
    const paths = site.pages.map((p) => p.path);
    expect(paths).toEqual(['index.html', 'foo.html', 'foo.slides.html']);
    expect(site.pages.find((p) => p.path === 'foo.slides.html')?.title).toBe('Foo — Slides');
    const errors = site.diagnostics.filter((d) => d.code === 'E_PAGE_COLLISION');
    expect(errors).toHaveLength(1);
    expect(errors[0]?.file).toBe('docs/foo.slides.md');
    expect(errors[0]?.message).toContain('the slide deck of docs/foo.md');
    expect(errors[0]?.message).toContain('foo.slides.html');
  });

  it('a nested index.md is a page like any other', () => {
    const site = buildSite([siteDoc('guides/index', 'Guides home')]);
    expect(site.pages.map((p) => p.path)).toEqual(['index.html', 'guides/index.html', 'guides/index.slides.html']);
    expect(site.diagnostics.filter((d) => d.code === 'E_PAGE_COLLISION')).toEqual([]);
  });

  it('chiltepin check reports the collision before a build, on the file that loses its page', async () => {
    const root = join(tmpdir(), `chiltepin-collide-${randomBytes(6).toString('hex')}`);
    await mkdir(join(root, 'docs'), { recursive: true });
    try {
      await writeFile(join(root, 'docs', 'index.md'), '```meta\ntitle: Home page doc\n```\n');
      await writeFile(join(root, 'docs', 'guide.md'), '```meta\ntitle: Guide\n```\n');
      const all = await runCheck({ patterns: ['docs/**/*.md'], cwd: root, docsRoot: 'docs' });
      const found = all.diagnostics.filter((d) => d.code === 'E_PAGE_COLLISION');
      expect(found).toHaveLength(1);
      expect(found[0]?.file).toBe(join('docs', 'index.md'));
      expect(all.exitCode).toBe(1);
      // Checking only the other doc stays clean: the finding belongs to index.md.
      const one = await runCheck({ patterns: ['docs/guide.md'], cwd: root, docsRoot: 'docs' });
      expect(one.diagnostics.filter((d) => d.code === 'E_PAGE_COLLISION')).toEqual([]);
      expect(one.exitCode).toBe(0);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('chiltepin build keeps the site index, names docs/index.md, and exits 1', async () => {
    const root = join(tmpdir(), `chiltepin-collide-${randomBytes(6).toString('hex')}`);
    await mkdir(join(root, 'docs'), { recursive: true });
    try {
      await writeFile(join(root, 'docs', 'index.md'), '```meta\ntitle: Home page doc\n```\n');
      await writeFile(join(root, 'docs', 'guide.md'), '```meta\ntitle: Guide\n```\n');
      const result = await runBuild({ cwd: root });
      expect(result.exitCode).toBe(1);
      expect(result.pages.map((p) => p.path).sort()).toEqual(['guide.html', 'guide.slides.html', 'index.html']);
      expect(await readFile(join(root, 'dist', 'index.html'), 'utf8')).toContain('<title>Documentation</title>');
      const error = result.diagnostics.find((d) => d.code === 'E_PAGE_COLLISION');
      expect(error?.file).toBe(join('docs', 'index.md'));
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

describe('percent-encoded image paths', () => {
  it('plans the copy of the file the path names, inside and outside the docs folder', () => {
    const docs: SiteDoc[] = [
      {
        slug: 'guides/pics',
        file: 'docs/guides/pics.md',
        doc: parseDocument(
          '```meta\ntitle: Pics\n```\n\n![In](my%20pic.png) ![Out](../../art/big%20map.png) ![Plain](plain.png)\n',
          'guides/pics',
        ),
      },
    ];
    const { assets, pages } = buildSite(docs);
    expect(assets).toEqual(
      expect.arrayContaining([
        { from: 'docs/guides/my pic.png', to: 'guides/my pic.png' },
        { from: 'art/big map.png', to: 'assets/files/art/big map.png' },
        { from: 'docs/guides/plain.png', to: 'guides/plain.png' },
      ]),
    );
    expect(assets).toHaveLength(3);
    const page = pages.find((p) => p.path === 'guides/pics.html')?.html ?? '';
    // Inside the docs folder the `src` stays as written; the browser decodes it to the copied name.
    expect(page).toContain('src="my%20pic.png"');
    // Outside it the `src` is rewritten, encoded for a URL again.
    expect(page).toContain('src="../assets/files/art/big%20map.png"');
  });

  it('chiltepin build copies docs/my pic.png for ![x](my%20pic.png), with no missing-image warning', async () => {
    const root = join(tmpdir(), `chiltepin-img-${randomBytes(6).toString('hex')}`);
    await mkdir(join(root, 'docs'), { recursive: true });
    try {
      await writeFile(join(root, 'docs', 'my pic.png'), 'PNG');
      await writeFile(join(root, 'docs', 'a.md'), '```meta\ntitle: A\n```\n\n![pic](my%20pic.png)\n');
      const result = await runBuild({ cwd: root });
      expect(result.missingAssets).toEqual([]);
      expect(result.assets).toEqual(['my pic.png']);
      expect(existsSync(join(root, 'dist', 'my pic.png'))).toBe(true);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
