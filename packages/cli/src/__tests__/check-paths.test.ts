/**
 * What `chiltepin check` (and the commands that run it: `review`, `sync --out`)
 * does with the paths it is given.
 *
 * - A path to a file is that file, whatever characters it holds. It is not a
 *   glob: `api (v2).md` must not match nothing.
 * - A path to a folder is every `.md` file below it.
 * - An argument that matches no file is reported (exit 2), so a typo never
 *   reads as a clean check. Bare `chiltepin check` with no docs stays exit 0.
 */

import { describe, expect, it } from 'vitest';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
import { runCheck } from '../commands/check.js';
import { runReview } from '../commands/review.js';
import { runSyncCsv } from '../commands/sync.js';
import { loadDocFiles, matchDocs } from '../io/files.js';
import { isChromiumAvailable } from '../io/pdf.js';

const BIN = resolve(import.meta.dirname, '../../dist/bin.js');
const built = existsSync(BIN);
const chromium = await isChromiumAvailable();

/** A doc with one error: its ref names an id that no block has. */
const BAD =
  '```meta\ntitle: Bad\n```\n\n```userstory\nrole: u\nwant: w\nsoThat: t\nlinks:\n  - { ref: "#missing", label: x }\n```\n';
const GOOD = '```meta\ntitle: Good\n```\n\nText.\n';

/** A temp project. `name` lets a test put special characters in the project path. */
async function project(name = 'proj'): Promise<{ root: string; cleanup: () => Promise<void> }> {
  const base = join(tmpdir(), `chiltepin-paths-${randomBytes(6).toString('hex')}`);
  const root = join(base, name);
  await mkdir(join(root, 'docs'), { recursive: true });
  return { root, cleanup: () => rm(base, { recursive: true, force: true }) };
}

function runBin(args: readonly string[], cwd: string): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((res, rej) => {
    const env: NodeJS.ProcessEnv = { ...process.env, CHILTEPIN_PLAIN: '1' };
    delete env['CI'];
    delete env['FORCE_COLOR'];
    const child = spawn('node', [BIN, ...args], { cwd, env });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (b: Buffer) => (stdout += b.toString('utf8')));
    child.stderr.on('data', (b: Buffer) => (stderr += b.toString('utf8')));
    child.on('error', rej);
    child.on('close', (code) => res({ code: code ?? -1, stdout, stderr }));
  });
}

describe('a path is not a glob', () => {
  it('checks a file whose name has parentheses', async () => {
    const { root, cleanup } = await project();
    try {
      await writeFile(join(root, 'docs', 'api (v2).md'), BAD);
      const result = await runCheck({ patterns: ['docs/api (v2).md'], cwd: root, docsRoot: 'docs' });
      expect(result.files).toEqual([join('docs', 'api (v2).md')]);
      expect(result.unmatched).toEqual([]);
      expect(result.exitCode).toBe(1);
      expect(result.diagnostics.some((d) => d.code === 'E_DANGLING_REF')).toBe(true);
    } finally {
      await cleanup();
    }
  });

  it('checks a file below folders named with [brackets], {braces}, and a leading !', async () => {
    const { root, cleanup } = await project();
    try {
      const dir = join(root, 'docs', '[draft] {x}');
      await mkdir(dir, { recursive: true });
      await writeFile(join(dir, '!bad.md'), BAD);
      const rel = join('docs', '[draft] {x}', '!bad.md');
      const { docs, unmatched } = await matchDocs([rel], root, 'docs');
      expect(docs.map((d) => d.file)).toEqual([rel]);
      expect(unmatched).toEqual([]);
    } finally {
      await cleanup();
    }
  });

  it('a folder argument checks every .md file below it, and skips node_modules', async () => {
    const { root, cleanup } = await project();
    try {
      await mkdir(join(root, 'docs', 'guides'), { recursive: true });
      await mkdir(join(root, 'node_modules', 'pkg'), { recursive: true });
      await writeFile(join(root, 'docs', 'bad.md'), BAD);
      await writeFile(join(root, 'docs', 'guides', 'good.md'), GOOD);
      await writeFile(join(root, 'node_modules', 'pkg', 'README.md'), '# pkg\n');
      for (const arg of ['docs', 'docs/', '.']) {
        const result = await runCheck({ patterns: [arg], cwd: root, docsRoot: 'docs' });
        expect(result.files, `chiltepin check ${arg}`).toEqual([
          join('docs', 'bad.md'),
          join('docs', 'guides', 'good.md'),
        ]);
        expect(result.exitCode).toBe(1);
      }
    } finally {
      await cleanup();
    }
  });

  it('a glob still works, and a !pattern excludes from it', async () => {
    const { root, cleanup } = await project();
    try {
      await mkdir(join(root, 'docs', 'drafts'), { recursive: true });
      await writeFile(join(root, 'docs', 'good.md'), GOOD);
      await writeFile(join(root, 'docs', 'drafts', 'bad.md'), BAD);
      const all = await matchDocs(['docs/**/*.md'], root, 'docs');
      expect(all.docs).toHaveLength(2);
      const some = await matchDocs(['docs/**/*.md', '!docs/drafts/**'], root, 'docs');
      expect(some.docs.map((d) => d.file)).toEqual([join('docs', 'good.md')]);
      expect(some.unmatched).toEqual([]);
    } finally {
      await cleanup();
    }
  });

  it('names each argument that matches no file', async () => {
    const { root, cleanup } = await project();
    try {
      await writeFile(join(root, 'docs', 'good.md'), GOOD);
      const result = await runCheck({
        patterns: ['docs/good.md', 'docs/nope.md', 'drafts/**/*.md'],
        cwd: root,
        docsRoot: 'docs',
      });
      expect(result.files).toEqual([join('docs', 'good.md')]);
      expect(result.unmatched).toEqual(['docs/nope.md', 'drafts/**/*.md']);
    } finally {
      await cleanup();
    }
  });

  it('loadDocFiles reads a path as written, in a project folder with parentheses', async () => {
    const { root, cleanup } = await project('p (5)');
    try {
      const file = join(root, 'docs', 'bad.md');
      await writeFile(file, BAD);
      const docs = await loadDocFiles([file], root, 'docs');
      expect(docs.map((d) => d.slug)).toEqual(['bad']);
      // The absolute path as a glob matches nothing: this is what `review` sent before.
      const result = await runCheck({ patterns: [], files: [file], cwd: root, docsRoot: 'docs' });
      expect(result.files).toEqual([join('docs', 'bad.md')]);
      expect(result.exitCode).toBe(1);
    } finally {
      await cleanup();
    }
  });

  it('sync --out validates the doc it wrote when the path has parentheses', async () => {
    const { root, cleanup } = await project();
    try {
      await writeFile(join(root, 'data.csv'), 'name,qty\nbolt,2\nnut,3\n');
      const result = await runSyncCsv({ cwd: root, file: 'data.csv', out: 'docs/out (v1).md', block: 'table' });
      expect(result.exitCode).toBe(0);
      expect(result.check?.files).toEqual([join('docs', 'out (v1).md')]);
    } finally {
      await cleanup();
    }
  });
});

describe.skipIf(!chromium)('chiltepin review in a project folder with parentheses', () => {
  it('still carries the check errors of the file', async () => {
    const { root, cleanup } = await project('p (5)');
    try {
      await writeFile(join(root, 'docs', 'bad.md'), BAD);
      const result = await runReview({ cwd: root, input: 'docs/bad.md', output: join(root, 'out') });
      expect(result.issues.some((x) => x.code === 'E_DANGLING_REF')).toBe(true);
      expect(result.exitCode).toBe(1);
    } finally {
      await cleanup();
    }
  }, 60_000);
});

describe.skipIf(!built)('chiltepin check exit codes (built bin)', () => {
  it('an argument that matches nothing is exit 2, with the argument named on stderr', async () => {
    const { root, cleanup } = await project();
    try {
      await writeFile(join(root, 'docs', 'good.md'), GOOD);
      const typo = await runBin(['check', 'docs/nope.md'], root);
      expect(typo.code).toBe(2);
      expect(typo.stderr).toContain('No file matches "docs/nope.md"');
      expect(typo.stdout).not.toContain('OK'); // no "0 files checked" beside the error

      // The files that did match are still checked and printed.
      const mixed = await runBin(['check', 'docs/good.md', 'docs/nope.md', '--json'], root);
      expect(mixed.code).toBe(2);
      expect((JSON.parse(mixed.stdout) as { files: string[] }).files).toEqual([join('docs', 'good.md')]);
      expect(mixed.stderr).toContain('"docs/nope.md"');
    } finally {
      await cleanup();
    }
  }, 30_000);

  it('a folder argument finds the errors in it (exit 1), not zero files', async () => {
    const { root, cleanup } = await project();
    try {
      await writeFile(join(root, 'docs', 'bad.md'), BAD);
      const { code, stdout } = await runBin(['check', 'docs'], root);
      expect(code).toBe(1);
      expect(stdout).toContain('E_DANGLING_REF');
    } finally {
      await cleanup();
    }
  }, 30_000);

  it('bare check in a project with no docs stays exit 0', async () => {
    const { root, cleanup } = await project();
    try {
      const { code, stdout, stderr } = await runBin(['check'], root);
      expect(code).toBe(0);
      expect(stdout).toContain('0 files checked');
      expect(stderr).toBe('');
    } finally {
      await cleanup();
    }
  }, 30_000);
});
