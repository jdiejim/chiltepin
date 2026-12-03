/**
 * Arguments a command does not take are errors, not noise.
 *
 * `chiltepin init my-project` used to scaffold into the current folder and
 * drop `my-project`; `chiltepin build docs-typo` built the default folder.
 * A command group with no subcommand (`chiltepin sync`) is a usage error too.
 *
 * These run the built binary: the exit code is the contract.
 */

import { describe, expect, it } from 'vitest';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { randomBytes } from 'node:crypto';

const BIN = resolve(import.meta.dirname, '../../dist/bin.js');
const skipIfNotBuilt = !existsSync(BIN);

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

function tempDir(): string {
  const tmp = join(tmpdir(), `chiltepin-args-${randomBytes(6).toString('hex')}`);
  mkdirSync(tmp, { recursive: true });
  return tmp;
}

const DOC = '```meta\ntitle: Doc\n```\n';

describe.skipIf(skipIfNotBuilt)('extra positional arguments (built bin)', () => {
  it('chiltepin init <name> fails and writes nothing', async () => {
    const tmp = tempDir();
    try {
      const { code, stderr } = await runBin(['init', 'my-project'], tmp);
      expect(code).toBe(1);
      expect(stderr).toContain('too many arguments');
      expect(readdirSync(tmp)).toEqual([]);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }, 30_000);

  it('chiltepin build <dir> fails and builds nothing', async () => {
    const tmp = tempDir();
    try {
      mkdirSync(join(tmp, 'docs'));
      writeFileSync(join(tmp, 'docs', 'a.md'), DOC);
      const { code, stderr } = await runBin(['build', 'docs-typo'], tmp);
      expect(code).toBe(1);
      expect(stderr).toContain('too many arguments');
      expect(existsSync(join(tmp, 'dist'))).toBe(false);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }, 30_000);

  it('a second file on a one-file command fails: html, and the <file.md> shortcut', async () => {
    const tmp = tempDir();
    try {
      writeFileSync(join(tmp, 'a.md'), DOC);
      writeFileSync(join(tmp, 'b.md'), DOC);
      const html = await runBin(['html', 'a.md', 'b.md'], tmp);
      expect(html.code).toBe(1);
      expect(html.stderr).toContain('too many arguments');
      expect(existsSync(join(tmp, 'a.html'))).toBe(false);

      const shortcut = await runBin(['a.md', 'b.md'], tmp);
      expect(shortcut.code).toBe(1);
      expect(shortcut.stderr).toContain('too many arguments');
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }, 30_000);

  it('a mistyped command with an argument still reads "unknown command"', async () => {
    const tmp = tempDir();
    try {
      const { code, stderr } = await runBin(['chekc', 'docs/a.md'], tmp);
      expect(code).toBe(1);
      expect(stderr).toContain("unknown command 'chekc'");
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }, 30_000);

  it('a command that takes a list still takes every item: check a.md b.md', async () => {
    const tmp = tempDir();
    try {
      writeFileSync(join(tmp, 'a.md'), DOC);
      writeFileSync(join(tmp, 'b.md'), DOC);
      const { code, stdout } = await runBin(['check', 'a.md', 'b.md', '--json'], tmp);
      expect(code).toBe(0);
      expect((JSON.parse(stdout) as { files: string[] }).files).toEqual(['a.md', 'b.md']);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }, 30_000);

  it('one argument still works where a command takes one: block <type>, sync csv <file>', async () => {
    const tmp = tempDir();
    try {
      const block = await runBin(['block', 'sequence'], tmp);
      expect(block.code).toBe(0);
      const twoBlocks = await runBin(['block', 'sequence', 'erd'], tmp);
      expect(twoBlocks.code).toBe(1);

      writeFileSync(join(tmp, 'data.csv'), 'name,qty\nbolt,2\n');
      const csv = await runBin(['sync', 'csv', 'data.csv', '--block', 'table'], tmp);
      expect(csv.code).toBe(0);
      expect(csv.stdout).toContain('```table');
      const twoCsv = await runBin(['sync', 'csv', 'data.csv', 'other.csv'], tmp);
      expect(twoCsv.code).toBe(1);
      expect(twoCsv.stderr).toContain('too many arguments');
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }, 30_000);
});

describe.skipIf(skipIfNotBuilt)('a command group with no subcommand (built bin)', () => {
  it('chiltepin sync prints its help on stderr and exits 1', async () => {
    const tmp = tempDir();
    try {
      const { code, stderr } = await runBin(['sync'], tmp);
      expect(code).toBe(1);
      expect(stderr).toContain('Usage: chiltepin sync');
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }, 30_000);

  it('asking for help is still exit 0: --help, sync --help, check --help', async () => {
    const tmp = tempDir();
    try {
      for (const args of [['--help'], ['sync', '--help'], ['check', '--help']]) {
        const { code } = await runBin(args, tmp);
        expect(code, `chiltepin ${args.join(' ')}`).toBe(0);
      }
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }, 30_000);
});
