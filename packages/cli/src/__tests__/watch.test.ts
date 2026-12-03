/**
 * `createConfigWatcher` must see `chiltepin.config.*` writes at the project
 * root — that's what keeps `chiltepin serve` and the studio's Site mode in step
 * with config changes — and nothing else.
 */

import { afterEach, describe, expect, it } from 'vitest';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { createConfigWatcher, createDocsWatcher, type ConfigWatcher } from '../io/watch.js';

const roots: string[] = [];
const watchers: ConfigWatcher[] = [];

function scaffold(): { cwd: string } {
  const base = join(tmpdir(), `chiltepin-watch-${randomBytes(6).toString('hex')}`);
  const cwd = join(base, 'proj');
  mkdirSync(cwd, { recursive: true });
  roots.push(base);
  return { cwd };
}

afterEach(() => {
  for (const w of watchers.splice(0)) w.close();
  for (const r of roots.splice(0)) rmSync(r, { recursive: true, force: true });
});

/**
 * Fires `trigger` and polls until `count` grows past `from`, re-firing every
 * ~400ms: freshly created fs.watch watchers arm asynchronously, so a write
 * racing the arming can be missed entirely. Re-triggering mirrors reality —
 * users act long after the watcher armed — and keeps the test deterministic.
 */
async function triggerAndWait(
  count: () => number,
  from: number,
  trigger: () => void,
  label: string,
): Promise<void> {
  const deadline = Date.now() + 8_000;
  let lastFire = 0;
  while (Date.now() < deadline) {
    if (count() > from) return;
    if (Date.now() - lastFire > 400) {
      lastFire = Date.now();
      trigger();
    }
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error(`${label}: no watcher event within 8s`);
}

describe('createConfigWatcher', () => {
  it('fires for project chiltepin.config.* writes, including files created after startup', async () => {
    const { cwd } = scaffold();
    let n = 0;
    watchers.push(createConfigWatcher(cwd, () => (n += 1)));

    const writeConfig = (): void =>
      writeFileSync(join(cwd, 'chiltepin.config.json'), '{ "docsDir": "docs" }\n');
    await triggerAndWait(() => n, 0, writeConfig, 'project config write');

    const before = n;
    const writeYaml = (): void => writeFileSync(join(cwd, 'chiltepin.config.yml'), 'docsDir: docs\n');
    await triggerAndWait(() => n, before, writeYaml, 'second config file');
  }, 20_000);

  it('ignores unrelated files in the project root', async () => {
    const { cwd } = scaffold();
    let n = 0;
    watchers.push(createConfigWatcher(cwd, () => (n += 1)));
    writeFileSync(join(cwd, 'README.md'), 'hi\n');
    writeFileSync(join(cwd, 'chiltepin.theme.json'), '{}\n'); // a leftover from older versions
    await new Promise((r) => setTimeout(r, 300));
    expect(n).toBe(0);
  });

  it('is inert (but closeable) when nothing exists to watch', () => {
    const base = join(tmpdir(), `chiltepin-watch-${randomBytes(6).toString('hex')}`);
    roots.push(base);
    const w = createConfigWatcher(join(base, 'nope'), () => {});
    w.close(); // no throw
  });
});

describe('createDocsWatcher', () => {
  it('waits for a docs folder that does not exist yet, then reports it and what changes in it', async () => {
    const { cwd } = scaffold();
    const docs = join(cwd, 'docs');
    const events: Array<string | undefined> = [];
    watchers.push(createDocsWatcher(docs, (p) => events.push(p)));

    // The folder appears (a first save from the studio, or `chiltepin init`).
    // That moment is one event with no path: the files in it made no event.
    // Each re-fire makes the folder again, so one creation lands after the
    // watcher armed.
    await triggerAndWait(
      () => events.length,
      0,
      () => {
        rmSync(docs, { recursive: true, force: true });
        mkdirSync(docs, { recursive: true });
        writeFileSync(join(docs, 'first.md'), 'one\n');
      },
      'docs folder created',
    );
    expect(events[0]).toBeUndefined();

    // From here on it is a normal watch.
    const before = events.length;
    let n = 0;
    await triggerAndWait(
      () => events.length,
      before,
      () => writeFileSync(join(docs, 'second.md'), `two ${String((n += 1))}\n`),
      'write in the new docs folder',
    );
    expect(events.slice(before).some((p) => p === undefined || p.endsWith('second.md'))).toBe(true);
  }, 20_000);

  it('resync starts the watch when nothing saw the folder appear', async () => {
    const { cwd } = scaffold();
    // Two levels down: the parent does not exist, so there is nothing to wait on.
    const docs = join(cwd, 'a', 'docs');
    const events: Array<string | undefined> = [];
    const w = createDocsWatcher(docs, (p) => events.push(p));
    watchers.push(w);
    mkdirSync(docs, { recursive: true });
    w.resync();
    expect(events).toEqual([undefined]); // the start is reported at once

    let n = 0;
    await triggerAndWait(
      () => events.length,
      1,
      () => writeFileSync(join(docs, 'doc.md'), `x ${String((n += 1))}\n`),
      'write after resync',
    );
  }, 20_000);

  it('is closeable when the folder never appears', () => {
    const base = join(tmpdir(), `chiltepin-watch-${randomBytes(6).toString('hex')}`);
    roots.push(base);
    const w = createDocsWatcher(join(base, 'nope', 'docs'), () => {});
    w.resync(); // nothing to start
    w.close(); // no throw
  });
});
