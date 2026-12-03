/**
 * `chiltepin init` in a project that already has a config.
 *
 * `chiltepin.config.json` loads before `chiltepin.config.yml`, `.yaml`, and
 * every legacy `avodado.config.*`. So `init` must not write a new
 * `chiltepin.config.json` beside one of those: the new file would take the
 * place of the project's settings. The starter docs go where the project's
 * config says the docs are.
 */

import { describe, expect, it } from 'vitest';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { runInit } from '../commands/init.js';
import { loadConfig } from '../io/config.js';

async function tempDir(): Promise<{ root: string; cleanup: () => Promise<void> }> {
  const root = join(tmpdir(), `chiltepin-init-${randomBytes(6).toString('hex')}`);
  await mkdir(root, { recursive: true });
  return { root, cleanup: () => rm(root, { recursive: true, force: true }) };
}

describe('runInit with an existing config', () => {
  it.each([
    ['chiltepin.config.yml', 'docsDir: documentation\noutDir: site\n'],
    ['chiltepin.config.yaml', 'docsDir: documentation\noutDir: site\n'],
    ['avodado.config.json', '{ "docsDir": "documentation", "outDir": "site" }\n'],
  ])('%s is kept: no chiltepin.config.json, and the starter docs go to its docsDir', async (name, body) => {
    const { root, cleanup } = await tempDir();
    try {
      await writeFile(join(root, name), body);
      const result = await runInit({ cwd: root });

      expect(existsSync(join(root, 'chiltepin.config.json'))).toBe(false);
      expect(result.skipped).toEqual([name]);
      expect(result.created).toEqual(['documentation/getting-started.md', 'documentation/tutorial.md']);
      expect(existsSync(join(root, 'documentation', 'getting-started.md'))).toBe(true);
      expect(existsSync(join(root, 'docs'))).toBe(false);
      // The project's settings are still the ones that load.
      expect(await loadConfig(root)).toMatchObject({ docsDir: 'documentation', outDir: 'site' });
    } finally {
      await cleanup();
    }
  });

  it('--force does not write a second config beside the one the project has', async () => {
    const { root, cleanup } = await tempDir();
    try {
      await writeFile(join(root, 'chiltepin.config.yml'), 'docsDir: documentation\n');
      const result = await runInit({ cwd: root, force: true });
      expect(existsSync(join(root, 'chiltepin.config.json'))).toBe(false);
      expect(result.skipped).toEqual(['chiltepin.config.yml']);
      expect(await readFile(join(root, 'chiltepin.config.yml'), 'utf8')).toBe('docsDir: documentation\n');
    } finally {
      await cleanup();
    }
  });

  it('an existing chiltepin.config.json also decides where the starter docs go', async () => {
    const { root, cleanup } = await tempDir();
    try {
      await writeFile(join(root, 'chiltepin.config.json'), '{ "docsDir": "handbook" }\n');
      const result = await runInit({ cwd: root });
      expect(result.skipped).toEqual(['chiltepin.config.json']);
      expect(result.created).toEqual(['handbook/getting-started.md', 'handbook/tutorial.md']);
      expect(existsSync(join(root, 'docs'))).toBe(false);
    } finally {
      await cleanup();
    }
  });

  it('a config that does not load falls back to docs/', async () => {
    const { root, cleanup } = await tempDir();
    try {
      await writeFile(join(root, 'chiltepin.config.json'), '{ not json');
      const result = await runInit({ cwd: root });
      expect(result.skipped).toEqual(['chiltepin.config.json']);
      expect(result.created).toEqual(['docs/getting-started.md', 'docs/tutorial.md']);
    } finally {
      await cleanup();
    }
  });
});
