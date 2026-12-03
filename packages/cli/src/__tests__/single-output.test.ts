/**
 * `chiltepin html | slides | pdf` on one document: where the output goes, how
 * the source is read, and what happens to the images the document names.
 *
 * - The export never replaces its own source, whatever the source is called.
 * - The source is decoded like `chiltepin check` decodes it: a UTF-8 byte
 *   order mark is not part of the text, and a file that is not UTF-8 is an
 *   error, not a page of replacement characters.
 * - An output that is not beside its source carries its local images.
 *
 * Every case runs in its own temp directory.
 */

import { describe, expect, it } from 'vitest';
import { mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { isChromiumAvailable } from '../io/pdf.js';
import { inlineLocalImages } from '../io/images.js';
import { readDocSource } from '../io/files.js';
import { runSingle } from '../commands/single.js';

async function temp(): Promise<{ root: string; cleanup: () => Promise<void> }> {
  const root = join(tmpdir(), `chiltepin-single-${randomBytes(6).toString('hex')}`);
  await mkdir(root, { recursive: true });
  return { root, cleanup: () => rm(root, { recursive: true, force: true }) };
}

const DOC = '```meta\ntitle: Notes\n```\n\n## Hello\n\nSome text.\n';

/** A 1×1 PNG. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

const chromium = await isChromiumAvailable();

describe('the output never replaces the source', () => {
  it.each(['notes.markdown', 'notes.txt', 'NOTES'])(
    'html on %s writes beside it and leaves it byte-identical',
    async (name) => {
      const { root, cleanup } = await temp();
      try {
        await writeFile(join(root, name), DOC);
        const result = await runSingle({ cwd: root, input: name, format: 'html' });
        expect(result.output).toBe(join(root, `${name}.html`));
        expect(await readFile(join(root, name), 'utf8')).toBe(DOC);
        expect(await readFile(result.output, 'utf8')).toContain('<title>Notes</title>');
      } finally {
        await cleanup();
      }
    },
  );

  it('slides on a file with no .md suffix takes the deck extension at its end', async () => {
    const { root, cleanup } = await temp();
    try {
      await writeFile(join(root, 'notes.txt'), DOC);
      const result = await runSingle({ cwd: root, input: 'notes.txt', format: 'slides' });
      expect(result.output).toBe(join(root, 'notes.txt.slides.html'));
      expect(await readFile(join(root, 'notes.txt'), 'utf8')).toBe(DOC);
    } finally {
      await cleanup();
    }
  });

  it('a .md input still gets the sibling name', async () => {
    const { root, cleanup } = await temp();
    try {
      await writeFile(join(root, 'doc.md'), DOC);
      const result = await runSingle({ cwd: root, input: 'doc.md', format: 'html' });
      expect(result.output).toBe(join(root, 'doc.html'));
    } finally {
      await cleanup();
    }
  });

  it('refuses -o that names the source, with --force too', async () => {
    const { root, cleanup } = await temp();
    try {
      await writeFile(join(root, 'doc.md'), DOC);
      await expect(
        runSingle({ cwd: root, input: 'doc.md', format: 'html', output: 'doc.md', force: true }),
      ).rejects.toThrow(/source document/);
      expect(await readFile(join(root, 'doc.md'), 'utf8')).toBe(DOC);
    } finally {
      await cleanup();
    }
  });
});

describe('the source is read as check reads it', () => {
  it('a UTF-8 byte order mark does not hide the first fence', async () => {
    const { root, cleanup } = await temp();
    try {
      const bom = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(DOC, 'utf8')]);
      await writeFile(join(root, 'bom.md'), bom);
      expect(await readDocSource(join(root, 'bom.md'))).toBe(DOC);
      const result = await runSingle({ cwd: root, input: 'bom.md', format: 'html' });
      const html = await readFile(result.output, 'utf8');
      expect(html).toContain('<title>Notes</title>');
      expect(html).not.toContain('<title>Untitled</title>');
    } finally {
      await cleanup();
    }
  });

  it('a file that is not UTF-8 is an error that names the file and the fix', async () => {
    const { root, cleanup } = await temp();
    try {
      // UTF-16 LE byte order mark, then text.
      await writeFile(join(root, 'wide.md'), Buffer.from([0xff, 0xfe, 0x23, 0x00, 0x20, 0x00]));
      await expect(runSingle({ cwd: root, input: 'wide.md', format: 'html' })).rejects.toThrow(
        /wide\.md: The file is not UTF-8.*Re-save the file as UTF-8/s,
      );
    } finally {
      await cleanup();
    }
  });
});

describe('local images', () => {
  const WITH_IMAGE = '```meta\ntitle: Img\n```\n\n## Pic\n\n![a pixel](pic.png)\n\n![missing](nope.png)\n\n![remote](https://example.com/x.png)\n';

  it('inlineLocalImages inlines a local image and leaves a URL and a missing file as written', async () => {
    const { root, cleanup } = await temp();
    try {
      await writeFile(join(root, 'pic.png'), PNG);
      await writeFile(join(root, 'my pic.png'), PNG);
      const html =
        '<img src="pic.png" alt="a"><img alt="b" src="my%20pic.png"><img src="nope.png">' +
        '<img src="https://example.com/x.png"><img src="/abs.png"><img src="notes.txt">';
      const out = await inlineLocalImages(html, root);
      const uri = `data:image/png;base64,${PNG.toString('base64')}`;
      expect(out).toContain(`<img src="${uri}" alt="a">`);
      expect(out).toContain(`<img alt="b" src="${uri}">`);
      expect(out).toContain('<img src="nope.png">');
      expect(out).toContain('<img src="https://example.com/x.png">');
      expect(out).toContain('<img src="/abs.png">');
      expect(out).toContain('<img src="notes.txt">');
    } finally {
      await cleanup();
    }
  });

  it('a preview (written to the temp folder) carries its local images', async () => {
    const { root, cleanup } = await temp();
    try {
      await writeFile(join(root, 'pic.png'), PNG);
      await writeFile(join(root, 'doc.md'), WITH_IMAGE);
      const result = await runSingle({ cwd: root, input: 'doc.md', format: 'html', preview: true, open: false });
      try {
        const html = await readFile(result.output, 'utf8');
        expect(html).toContain(`src="data:image/png;base64,${PNG.toString('base64')}"`);
        expect(html).toContain('src="nope.png"');
        expect(html).toContain('src="https://example.com/x.png"');
      } finally {
        await rm(result.output, { force: true });
      }
    } finally {
      await cleanup();
    }
  });

  it('an export to another folder carries its images; an export beside the source keeps the paths', async () => {
    const { root, cleanup } = await temp();
    try {
      await writeFile(join(root, 'pic.png'), PNG);
      await writeFile(join(root, 'doc.md'), WITH_IMAGE);
      const away = await runSingle({ cwd: root, input: 'doc.md', format: 'html', output: 'out/doc.html' });
      expect(await readFile(away.output, 'utf8')).toContain('src="data:image/png;base64,');
      const beside = await runSingle({ cwd: root, input: 'doc.md', format: 'html' });
      const html = await readFile(beside.output, 'utf8');
      expect(html).toContain('src="pic.png"');
      expect(html).not.toContain('src="data:image/png;base64,');
    } finally {
      await cleanup();
    }
  });

  it.skipIf(!chromium)(
    'a PDF holds the image: it is larger than the PDF of the same doc with the image missing',
    async () => {
      const { root, cleanup } = await temp();
      try {
        // A drawing with 2,000 shapes: enough vector data to show in the PDF size.
        const shapes = Array.from(
          { length: 2000 },
          (_, i) =>
            `<rect x="${(i * 37) % 397}" y="${(i * 91) % 197}" width="3" height="3" fill="hsl(${(i * 47) % 360} 70% 50%)"/>`,
        ).join('');
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">${shapes}</svg>`;
        await writeFile(join(root, 'pic.svg'), svg);
        await writeFile(join(root, 'with.md'), '```meta\ntitle: Img\n```\n\n![alt](pic.svg)\n');
        await writeFile(join(root, 'without.md'), '```meta\ntitle: Img\n```\n\n![alt](gone.svg)\n');
        const withImage = await runSingle({ cwd: root, input: 'with.md', format: 'pdf' });
        const without = await runSingle({ cwd: root, input: 'without.md', format: 'pdf' });
        expect(withImage.bytes).toBeGreaterThan(without.bytes + 1_000);
      } finally {
        await cleanup();
      }
    },
    60_000,
  );
});
