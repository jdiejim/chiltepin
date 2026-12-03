/**
 * The studio's built-site cache (`createLazyCache`).
 *
 * The case that matters: a change that lands while a build runs. The build
 * read the docs before the change, so its result is old. It must not be
 * marked fresh, and a request made after the change must not get it.
 */

import { describe, expect, it } from 'vitest';
import { createLazyCache } from '../commands/siteCache.js';

/** A build function the test finishes by hand, one call at a time. */
function manualBuild(): {
  build: () => Promise<string>;
  calls: () => number;
  finish: (call: number, value: string) => void;
  fail: (call: number, message: string) => void;
} {
  const pending: Array<{ resolve: (v: string) => void; reject: (e: Error) => void }> = [];
  return {
    build: () =>
      new Promise<string>((resolve, reject) => {
        pending.push({ resolve, reject });
      }),
    calls: () => pending.length,
    finish: (call, value) => pending[call - 1]?.resolve(value),
    fail: (call, message) => pending[call - 1]?.reject(new Error(message)),
  };
}

describe('createLazyCache', () => {
  it('builds on the first get, shares one build in flight, and reuses the value', async () => {
    const m = manualBuild();
    const cache = createLazyCache(m.build);
    expect(m.calls()).toBe(0);
    const a = cache.get();
    const b = cache.get();
    expect(m.calls()).toBe(1);
    m.finish(1, 'v1');
    expect(await a).toBe('v1');
    expect(await b).toBe('v1');
    expect(await cache.get()).toBe('v1');
    expect(m.calls()).toBe(1);
  });

  it('builds again after invalidate', async () => {
    const m = manualBuild();
    const cache = createLazyCache(m.build);
    const first = cache.get();
    m.finish(1, 'v1');
    await first;
    cache.invalidate();
    const second = cache.get();
    expect(m.calls()).toBe(2);
    m.finish(2, 'v2');
    expect(await second).toBe('v2');
  });

  it('a change during a build: the next get starts a new build and never gets the old result', async () => {
    const m = manualBuild();
    const cache = createLazyCache(m.build);
    const before = cache.get(); // build 1 reads the docs…
    cache.invalidate(); // …and a doc changes while it runs
    const after = cache.get();
    expect(m.calls()).toBe(2); // not joined to build 1

    m.finish(1, 'old');
    expect(await before).toBe('old');
    // Build 1 is done, but its result is from before the change: not fresh.
    const again = cache.get();
    expect(m.calls()).toBe(2); // shares build 2, which is still current
    m.finish(2, 'new');
    expect(await after).toBe('new');
    expect(await again).toBe('new');
    expect(await cache.get()).toBe('new');
    expect(m.calls()).toBe(2);
  });

  it('an old build that finishes last does not replace the newer value', async () => {
    const m = manualBuild();
    const cache = createLazyCache(m.build);
    const first = cache.get();
    cache.invalidate();
    const second = cache.get();
    m.finish(2, 'new');
    expect(await second).toBe('new');
    m.finish(1, 'old');
    await first;
    expect(await cache.get()).toBe('new');
    expect(m.calls()).toBe(2);
  });

  it('a build that throws keeps the last good value, and the next get tries again', async () => {
    const m = manualBuild();
    const cache = createLazyCache(m.build);
    const first = cache.get();
    m.finish(1, 'good');
    await first;
    cache.invalidate();
    const second = cache.get();
    m.fail(2, 'half-saved doc');
    expect(await second).toBe('good');
    const third = cache.get();
    expect(m.calls()).toBe(3);
    m.finish(3, 'fixed');
    expect(await third).toBe('fixed');
  });

  it('a first build that throws rejects: there is nothing to fall back to', async () => {
    const m = manualBuild();
    const cache = createLazyCache(m.build);
    const first = cache.get();
    m.fail(1, 'no docs folder');
    await expect(first).rejects.toThrow('no docs folder');
  });
});
