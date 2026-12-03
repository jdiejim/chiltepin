import { describe, expect, it } from 'vitest';
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { networkInterfaces, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { randomBytes } from 'node:crypto';

const BIN = resolve(import.meta.dirname, '../../dist/bin.js');

const skipIfNotBuilt = !existsSync(BIN);
if (skipIfNotBuilt) {
  console.warn(`[skip] serve e2e — built bin not found at ${BIN}. Run: pnpm build`);
}

/** Waits for the printed URL and extracts the (ephemeral) port. */
function waitForPort(child: ChildProcessWithoutNullStreams): Promise<number> {
  return new Promise((res, rej) => {
    let out = '';
    const timer = setTimeout(
      () => rej(new Error(`serve never printed a port. Output so far:\n${out}`)),
      10_000,
    );
    child.stdout.on('data', (b: Buffer) => {
      out += b.toString('utf8');
      const m = /localhost:(\d+)/.exec(out);
      if (m !== null) {
        clearTimeout(timer);
        res(Number(m[1]));
      }
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      rej(err);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      rej(new Error(`serve exited early (code ${String(code)}). Output:\n${out}`));
    });
  });
}

describe.skipIf(skipIfNotBuilt)('chiltepin serve (built bin)', () => {
  it('serves the site from memory, injects live reload, and exits cleanly on SIGINT', async () => {
    const tmp = join(tmpdir(), `chiltepin-serve-${randomBytes(6).toString('hex')}`);
    mkdirSync(join(tmp, 'docs'), { recursive: true });
    writeFileSync(
      join(tmp, 'docs', 'getting-started.md'),
      '```meta\ntitle: Getting started\nsubtitle: A fixture doc\n```\n\nHello from the fixture.\n',
    );

    const child = spawn('node', [BIN, 'serve', '--no-open', '--port', '0'], {
      cwd: tmp,
      env: { ...process.env, CHILTEPIN_PLAIN: '1' },
    });
    try {
      const port = await waitForPort(child);

      // `/` → the index page.
      const indexRes = await fetch(`http://127.0.0.1:${port}/`);
      expect(indexRes.status).toBe(200);
      const indexHtml = await indexRes.text();
      expect(indexHtml).toContain('Getting started');
      expect(indexHtml).toContain('idx-card');

      // `/<slug>.html` → the doc page, with the injected EventSource script
      // and the Doc | Slides toggle.
      const pageRes = await fetch(`http://127.0.0.1:${port}/getting-started.html`);
      expect(pageRes.status).toBe(200);
      const pageHtml = await pageRes.text();
      expect(pageHtml).toContain(`new EventSource('/__events').onmessage=()=>location.reload()`);
      expect(pageHtml).toContain('Hello from the fixture.');
      expect(pageHtml).toContain('class="view-toggle"');
      expect(pageHtml).toContain('<a href="getting-started.slides.html">Slides</a>');

      // `/<slug>.slides.html` → the deck view: deck markup + back-link pill +
      // the same live-reload script.
      const deckRes = await fetch(`http://127.0.0.1:${port}/getting-started.slides.html`);
      expect(deckRes.status).toBe(200);
      const deckHtml = await deckRes.text();
      expect(deckHtml).toContain('class="deck-nav"');
      expect(deckHtml).toContain('class="deck-doc-link" href="getting-started.html"');
      expect(deckHtml).toContain(`new EventSource('/__events').onmessage=()=>location.reload()`);

      // SIGINT → clean exit within 2s.
      const started = Date.now();
      const exit = new Promise<number | null>((res) => child.once('close', res));
      child.kill('SIGINT');
      const code = await exit;
      expect(Date.now() - started).toBeLessThanOrEqual(2_000);
      expect(code).toBe(0);
    } finally {
      if (child.exitCode === null) child.kill('SIGKILL');
      rmSync(tmp, { recursive: true, force: true });
    }
  }, 20_000);
});

/** Starts `chiltepin serve` on a temp project with one doc; `stop` ends it and removes the project. */
async function startServe(): Promise<{ tmp: string; port: number; stop: () => void }> {
  const tmp = join(tmpdir(), `chiltepin-serve-${randomBytes(6).toString('hex')}`);
  mkdirSync(join(tmp, 'docs'), { recursive: true });
  writeFileSync(join(tmp, 'docs', 'getting-started.md'), '```meta\ntitle: Getting started\n```\n\nHello.\n');
  const child = spawn('node', [BIN, 'serve', '--no-open', '--port', '0'], {
    cwd: tmp,
    env: { ...process.env, CHILTEPIN_PLAIN: '1' },
  });
  const stop = (): void => {
    if (child.exitCode === null) child.kill('SIGKILL');
    rmSync(tmp, { recursive: true, force: true });
  };
  try {
    return { tmp, port: await waitForPort(child), stop };
  } catch (err) {
    stop();
    throw err;
  }
}

describe.skipIf(skipIfNotBuilt)('chiltepin serve — loopback only, and current (built bin)', () => {
  it('listens on 127.0.0.1 only: not on ::1, not on the addresses of the network', async () => {
    const s = await startServe();
    try {
      expect((await fetch(`http://127.0.0.1:${s.port}/`)).status).toBe(200);
      // Every other address of this machine refuses the connection. Before,
      // the server listened on every interface, and each of these answered.
      const others = ['[::1]'];
      for (const list of Object.values(networkInterfaces())) {
        for (const a of list ?? []) {
          if (a.family === 'IPv4' && !a.internal) others.push(a.address);
        }
      }
      for (const host of others) {
        await expect(
          fetch(`http://${host}:${s.port}/`, { signal: AbortSignal.timeout(3_000) }),
          `http://${host}:${s.port}/ must not answer`,
        ).rejects.toThrow();
      }
    } finally {
      s.stop();
    }
  }, 30_000);

  it('reads the config again when it changes: the pages follow a new colorScheme', async () => {
    const s = await startServe();
    try {
      const page = async (): Promise<string> =>
        (await fetch(`http://127.0.0.1:${s.port}/getting-started.html`)).text();
      // The stamp on <html>: the stylesheet names the attribute too.
      const LIGHT = /<html[^>]*data-theme="light"/;
      expect(await page()).not.toMatch(LIGHT);

      // Re-fire the write: one that races the watcher's arming can be missed.
      const deadline = Date.now() + 10_000;
      let html = '';
      let n = 0;
      while (!LIGHT.test(html) && Date.now() < deadline) {
        writeFileSync(
          join(s.tmp, 'chiltepin.config.json'),
          `{ "docsDir": "docs", "colorScheme": "light", "n": ${String((n += 1))} }\n`,
        );
        await new Promise((r) => setTimeout(r, 400));
        html = await page();
      }
      expect(html).toMatch(LIGHT);
    } finally {
      s.stop();
    }
  }, 30_000);
});
