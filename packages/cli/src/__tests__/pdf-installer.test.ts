/**
 * The one-time Chromium download must not write to this process's stdout.
 *
 * Playwright's installer prints its progress on stdout. `chiltepin review
 * --json` and `chiltepin shots --json` print JSON there, so the installer
 * child gets `INSTALLER_STDIO`: its stdout goes to our stderr.
 *
 * The test does not download anything. A small parent process starts a child
 * with the same stdio setting, and the test reads which stream the child's
 * stdout text arrives on.
 */

import { describe, expect, it } from 'vitest';
import { spawn } from 'node:child_process';
import { INSTALLER_STDIO } from '../io/pdf.js';

/** Runs a parent that starts a child with `stdio`; returns what the parent wrote where. */
function runParent(stdio: readonly unknown[]): Promise<{ stdout: string; stderr: string }> {
  const parent = `
    const { spawn } = require('node:child_process');
    const child = spawn(process.execPath, ['-e', 'console.log("PROGRESS on stdout"); console.error("NOTE on stderr")'], {
      stdio: JSON.parse(process.argv[1]),
    });
    child.on('exit', () => console.log('{"ok":true}'));
  `;
  return new Promise((res, rej) => {
    const p = spawn(process.execPath, ['-e', parent, JSON.stringify(stdio)]);
    let stdout = '';
    let stderr = '';
    p.stdout.on('data', (b: Buffer) => (stdout += b.toString('utf8')));
    p.stderr.on('data', (b: Buffer) => (stderr += b.toString('utf8')));
    p.on('error', rej);
    p.on('close', () => res({ stdout, stderr }));
  });
}

describe('the Chromium installer child', () => {
  it('writes its stdout to our stderr, so our stdout stays JSON', async () => {
    const { stdout, stderr } = await runParent(INSTALLER_STDIO);
    expect(JSON.parse(stdout)).toEqual({ ok: true });
    expect(stderr).toContain('PROGRESS on stdout');
    expect(stderr).toContain('NOTE on stderr');
  }, 20_000);

  it('the old setting (inherit) is what put the progress in the JSON', async () => {
    const { stdout } = await runParent(['ignore', 'inherit', 'inherit']);
    expect(stdout).toContain('PROGRESS on stdout');
    expect(() => JSON.parse(stdout) as unknown).toThrow();
  }, 20_000);
});
