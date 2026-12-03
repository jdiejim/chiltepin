import { describe, expect, it } from 'vitest';
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync, rmSync } from 'node:fs';
import { get, request } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { randomBytes, createHash } from 'node:crypto';

const BIN = resolve(import.meta.dirname, '../../dist/bin.js');

const skipIfNotBuilt = !existsSync(BIN);
if (skipIfNotBuilt) {
  console.warn(`[skip] studio e2e — built bin not found at ${BIN}. Run: pnpm build`);
}

const sha256 = (s: string): string => createHash('sha256').update(s, 'utf8').digest('hex');

const FIXTURE_DOC =
  '```meta\ntitle: Getting started\nsubtitle: A fixture doc\n```\n\nHello from the fixture.\n';

/** Waits for the printed URL and extracts the (ephemeral) port. */
function waitForPort(child: ChildProcessWithoutNullStreams): Promise<number> {
  return new Promise((res, rej) => {
    let out = '';
    const timer = setTimeout(
      () => rej(new Error(`studio never printed a port. Output so far:\n${out}`)),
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
      rej(new Error(`studio exited early (code ${String(code)}). Output:\n${out}`));
    });
  });
}

interface Studio {
  readonly tmp: string;
  readonly port: number;
  readonly child: ChildProcessWithoutNullStreams;
  /** SIGINT the server, assert a clean (code 0) exit, remove the tmp project. */
  stop(): Promise<void>;
}

/** Scaffolds a tmp project with one fixture doc and spawns `chiltepin studio` on it. */
async function startStudio(opts?: {
  /** Extra scaffolding inside the tmp project before the server starts. */
  before?: (tmp: string) => void;
}): Promise<Studio> {
  const tmp = join(tmpdir(), `chiltepin-studio-${randomBytes(6).toString('hex')}`);
  mkdirSync(join(tmp, 'docs'), { recursive: true });
  writeFileSync(join(tmp, 'docs', 'getting-started.md'), FIXTURE_DOC);
  opts?.before?.(tmp);

  const env: NodeJS.ProcessEnv = { ...process.env, CHILTEPIN_PLAIN: '1' };
  delete env['CI'];
  delete env['FORCE_COLOR'];
  const child = spawn('node', [BIN, 'studio', '--no-open', '--port', '0'], { cwd: tmp, env });
  try {
    const port = await waitForPort(child);
    return {
      tmp,
      port,
      child,
      stop: async (): Promise<void> => {
        try {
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
      },
    };
  } catch (err) {
    if (child.exitCode === null) child.kill('SIGKILL');
    rmSync(tmp, { recursive: true, force: true });
    throw err;
  }
}

const api = (port: number, path: string): string => `http://127.0.0.1:${port}${path}`;

/**
 * One request with every header under the test's control. `fetch` does not
 * let a caller set `Host`, and the security tests are about that header.
 */
function raw(
  port: number,
  opts: { method?: string; path: string; headers?: Record<string, string>; body?: string },
): Promise<{ status: number; body: string }> {
  return new Promise((res, rej) => {
    const req = request(
      { host: '127.0.0.1', port, path: opts.path, method: opts.method ?? 'GET', headers: opts.headers ?? {} },
      (stream) => {
        let body = '';
        stream.on('data', (b: Buffer) => (body += b.toString('utf8')));
        stream.on('end', () => res({ status: stream.statusCode ?? 0, body }));
      },
    );
    req.on('error', rej);
    req.end(opts.body);
  });
}

/** Polls `read` until `done` accepts its value, or the time runs out. Returns the last value. */
async function until<T>(read: () => Promise<T>, done: (v: T) => boolean, ms = 8_000): Promise<T> {
  const deadline = Date.now() + ms;
  let value = await read();
  while (!done(value) && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 150));
    value = await read();
  }
  return value;
}

describe.skipIf(skipIfNotBuilt)('chiltepin studio (built bin)', () => {
  it('GET /api/meta and /api/docs describe the project', async () => {
    const s = await startStudio();
    try {
      const metaRes = await fetch(api(s.port, '/api/meta'));
      expect(metaRes.status).toBe(200);
      const meta = (await metaRes.json()) as { version: string; docsDir: string };
      expect(meta.version).toMatch(/^\d+\.\d+\.\d+/);
      // '0.0.0' is cliVersion()'s can't-find-my-package fallback — seeing it
      // means the version walk broke (as it did after the chiltepin rename).
      expect(meta.version).not.toBe('0.0.0');
      expect(meta.docsDir).toBe('docs');

      const docsRes = await fetch(api(s.port, '/api/docs'));
      expect(docsRes.status).toBe(200);
      const docs = (await docsRes.json()) as Array<{
        slug: string;
        file: string;
        title: string;
        mtimeMs: number;
      }>;
      expect(docs).toHaveLength(1);
      expect(docs[0]).toMatchObject({
        slug: 'getting-started',
        file: join('docs', 'getting-started.md'),
        title: 'Getting started',
        errorCount: 0,
      });
      expect(docs[0]?.mtimeMs).toBeGreaterThan(0);
    } finally {
      await s.stop();
    }
  }, 20_000);

  it('GET /api/docs carries a per-doc check errorCount (mtime-cached)', async () => {
    const s = await startStudio({
      before: (tmp) => {
        // Invalid enum value → one E_SCHEMA error from validateDocument.
        writeFileSync(
          join(tmp, 'docs', 'broken.md'),
          '```meta\ntitle: Broken\n```\n\n```callout\ntone: nope\nbody: hi\n```\n',
        );
      },
    });
    try {
      const list = async (): Promise<Array<{ slug: string; errorCount: number }>> => {
        const res = await fetch(api(s.port, '/api/docs'));
        expect(res.status).toBe(200);
        return (await res.json()) as Array<{ slug: string; errorCount: number }>;
      };
      const docs = await list();
      const bySlug = new Map(docs.map((d) => [d.slug, d]));
      expect(bySlug.get('getting-started')?.errorCount).toBe(0);
      expect(bySlug.get('broken')?.errorCount ?? 0).toBeGreaterThan(0);
      // Second list hits the mtime cache — same payload.
      expect(await list()).toEqual(docs);
    } finally {
      await s.stop();
    }
  }, 20_000);

  it('GET /api/doc/<slug> returns source + stable hash; missing slug 404s', async () => {
    const s = await startStudio();
    try {
      const res = await fetch(api(s.port, '/api/doc/getting-started'));
      expect(res.status).toBe(200);
      const body = (await res.json()) as { source: string; hash: string; mtimeMs: number };
      expect(body.source).toBe(FIXTURE_DOC);
      expect(body.hash).toBe(sha256(FIXTURE_DOC));

      const missing = await fetch(api(s.port, '/api/doc/nope'));
      expect(missing.status).toBe(404);
      expect(((await missing.json()) as { error: string }).error).toBeTruthy();
    } finally {
      await s.stop();
    }
  }, 20_000);

  it('PUT with the correct baseHash writes atomically and GET agrees', async () => {
    const s = await startStudio();
    try {
      const edited = FIXTURE_DOC + '\nAn edit from the studio.\n';
      const res = await fetch(api(s.port, '/api/doc/getting-started'), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source: edited, baseHash: sha256(FIXTURE_DOC) }),
      });
      expect(res.status).toBe(200);
      const body = (await res.json()) as { hash: string; mtimeMs: number };
      expect(body.hash).toBe(sha256(edited));

      // The file on disk is the source of truth — check it directly…
      expect(readFileSync(join(s.tmp, 'docs', 'getting-started.md'), 'utf8')).toBe(edited);
      // …and a fresh GET agrees.
      const after = (await (await fetch(api(s.port, '/api/doc/getting-started'))).json()) as {
        source: string;
        hash: string;
      };
      expect(after.source).toBe(edited);
      expect(after.hash).toBe(body.hash);
    } finally {
      await s.stop();
    }
  }, 20_000);

  it('PUT with a stale baseHash 409s with the current state; ?force=1 overrides', async () => {
    const s = await startStudio();
    try {
      const mine = FIXTURE_DOC + '\nMine.\n';
      const stale = await fetch(api(s.port, '/api/doc/getting-started'), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source: mine, baseHash: sha256('something else entirely') }),
      });
      expect(stale.status).toBe(409);
      const conflict = (await stale.json()) as { currentHash: string; currentSource: string };
      expect(conflict.currentHash).toBe(sha256(FIXTURE_DOC));
      expect(conflict.currentSource).toBe(FIXTURE_DOC);

      const forced = await fetch(api(s.port, '/api/doc/getting-started?force=1'), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source: mine, baseHash: sha256('something else entirely') }),
      });
      expect(forced.status).toBe(200);
      expect(readFileSync(join(s.tmp, 'docs', 'getting-started.md'), 'utf8')).toBe(mine);
    } finally {
      await s.stop();
    }
  }, 20_000);

  it('PUT to a new nested slug (no baseHash) creates the file and its directories', async () => {
    const s = await startStudio();
    try {
      const source = '```meta\ntitle: Deep doc\n```\n\nBorn in the studio.\n';
      const res = await fetch(api(s.port, '/api/doc/guides/advanced/deep'), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source }),
      });
      expect(res.status).toBe(200);
      const file = join(s.tmp, 'docs', 'guides', 'advanced', 'deep.md');
      expect(existsSync(file)).toBe(true);
      expect(readFileSync(file, 'utf8')).toBe(source);
    } finally {
      await s.stop();
    }
  }, 20_000);

  it('rejects path traversal out of the docs dir', async () => {
    const s = await startStudio();
    try {
      const secret = `top secret ${randomBytes(8).toString('hex')}`;
      writeFileSync(join(s.tmp, 'secret.md'), secret);
      // %2f keeps the ../ segments inside a single path component on the wire.
      const res = await fetch(api(s.port, '/api/doc/..%2f..%2fsecret'));
      expect(res.status).not.toBe(200);
      expect([400, 403, 404]).toContain(res.status);
      expect(await res.text()).not.toContain(secret);

      const put = await fetch(api(s.port, '/api/doc/..%2fescaped'), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source: 'nope' }),
      });
      expect(put.status).toBe(403);
      expect(existsSync(join(s.tmp, 'escaped.md'))).toBe(false);
    } finally {
      await s.stop();
    }
  }, 20_000);

  it('POST /api/export/pdf validates input (GET → 405, missing html → 400)', async () => {
    // The happy path launches Chromium — covered by pdf.test.ts,
    // gated on the browser being installed. Here we only assert the routes'
    // guards, which never touch Playwright.
    const s = await startStudio();
    try {
      for (const route of ['/api/export/pdf']) {
        const wrongMethod = await fetch(api(s.port, route));
        expect(wrongMethod.status).toBe(405);

        const badBody = await fetch(api(s.port, route), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ notHtml: true }),
        });
        expect(badBody.status).toBe(400);
        expect(((await badBody.json()) as { error: string }).error).toMatch(/html/i);
      }
    } finally {
      await s.stop();
    }
  }, 20_000);

  it('streams a typed fs event over /__events when a doc changes on disk', async () => {
    const s = await startStudio();
    try {
      const events = await new Promise<string>((res, rej) => {
        const timer = setTimeout(() => rej(new Error(`no fs event. Stream so far:\n${buf}`)), 5_000);
        let buf = '';
        const req = get(api(s.port, '/__events'), (stream) => {
          stream.on('data', (b: Buffer) => {
            buf += b.toString('utf8');
            if (buf.includes(':connected') && !buf.includes('"type"')) {
              // Connected — now edit the doc externally (an "outside" writer).
              writeFileSync(join(s.tmp, 'docs', 'getting-started.md'), FIXTURE_DOC + '\nMore.\n');
            }
            if (buf.includes('"type":"fs"')) {
              clearTimeout(timer);
              req.destroy();
              res(buf);
            }
          });
        });
        req.on('error', () => {
          /* destroyed on purpose once the event arrives */
        });
      });
      expect(events).toContain('"type":"fs"');
      expect(events).toContain('"slug":"getting-started"');
      expect(events).toContain(`"hash":"${sha256(FIXTURE_DOC + '\nMore.\n')}"`);
    } finally {
      await s.stop();
    }
  }, 20_000);

  it('streams {"type":"meta"} when chiltepin.config.* changes on disk', async () => {
    const s = await startStudio();
    try {
      let count = 0;
      let onConnected!: () => void;
      const ready = new Promise<void>((r) => (onConnected = r));
      const req = get(api(s.port, '/__events'), (stream) => {
        stream.on('data', (b: Buffer) => {
          const text = b.toString('utf8');
          if (text.includes(':connected')) onConnected();
          count += text.split('"type":"meta"').length - 1;
        });
      });
      req.on('error', () => {
        /* destroyed on purpose at the end */
      });
      await ready;

      // Re-fire every ~400ms: a write racing the watcher's arming can be missed.
      const deadline = Date.now() + 8_000;
      let lastFire = 0;
      while (count === 0 && Date.now() < deadline) {
        if (Date.now() - lastFire > 400) {
          lastFire = Date.now();
          writeFileSync(join(s.tmp, 'chiltepin.config.json'), '{ "docsDir": "docs", "richIndex": false }\n');
        }
        await new Promise((r) => setTimeout(r, 25));
      }
      expect(count).toBeGreaterThan(0);
      req.destroy();
    } finally {
      await s.stop();
    }
  }, 20_000);

  it('mounts the built site under /site/ — index, doc page, and deck, with live reload', async () => {
    const s = await startStudio();
    try {
      // /site/ → the index card grid, carrying the live-reload script that
      // points at /__events (same origin here — no page changes needed).
      const index = await fetch(api(s.port, '/site/'));
      expect(index.status).toBe(200);
      const indexHtml = await index.text();
      expect(indexHtml).toContain('idx-grid');
      expect(indexHtml).toContain('getting-started.html');
      expect(indexHtml).toContain("new EventSource('/__events')");

      // /site/<slug>.html → the doc page with sidebar nav + Doc|Slides toggle.
      const page = await fetch(api(s.port, '/site/getting-started.html'));
      expect(page.status).toBe(200);
      const pageHtml = await page.text();
      expect(pageHtml).toContain('Getting started');
      expect(pageHtml).toContain('site-nav');
      expect(pageHtml).toContain('view-toggle');
      expect(pageHtml).toContain('getting-started.slides.html'); // deck link is relative
      expect(pageHtml).toContain("new EventSource('/__events')");

      // /site/<slug>.slides.html → the companion deck with the back pill.
      const deck = await fetch(api(s.port, '/site/getting-started.slides.html'));
      expect(deck.status).toBe(200);
      const deckHtml = await deck.text();
      expect(deckHtml).toContain('deck-doc-link');
      expect(deckHtml).toContain("new EventSource('/__events')");

      // Unknown site paths 404 without touching the SPA fallback.
      expect((await fetch(api(s.port, '/site/nope.html'))).status).toBe(404);
    } finally {
      await s.stop();
    }
  }, 20_000);

  it('site pages rebuild after a docs change on disk (debounced invalidation)', async () => {
    const s = await startStudio();
    try {
      // Prime the lazy cache first.
      const before = await (await fetch(api(s.port, '/site/getting-started.html'))).text();
      expect(before).not.toContain('Edited for the site test.');

      writeFileSync(
        join(s.tmp, 'docs', 'getting-started.md'),
        FIXTURE_DOC + '\nEdited for the site test.\n',
      );
      // The invalidation is debounced fs-event driven — poll, bounded.
      let after = '';
      for (let i = 0; i < 40 && !after.includes('Edited for the site test.'); i++) {
        await new Promise((r) => setTimeout(r, 250));
        after = await (await fetch(api(s.port, '/site/getting-started.html'))).text();
      }
      expect(after).toContain('Edited for the site test.');
    } finally {
      await s.stop();
    }
  }, 20_000);

  it('nested slugs stay under /site/ with relative links back to the root', async () => {
    const s = await startStudio();
    try {
      const source = '```meta\ntitle: Deep guide\n```\n\nNested content.\n';
      const put = await fetch(api(s.port, '/api/doc/guides/deep'), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source }),
      });
      expect(put.status).toBe(200);

      // Poll: the PUT lands through the same debounced invalidation path.
      let html = '';
      for (let i = 0; i < 40; i++) {
        const res = await fetch(api(s.port, '/site/guides/deep.html'));
        if (res.status === 200) {
          html = await res.text();
          break;
        }
        await new Promise((r) => setTimeout(r, 250));
      }
      expect(html).toContain('Deep guide');
      // Nav links climb back to the site root relatively — they stay under /site/.
      expect(html).toContain('href="../index.html"');
      // The deck sibling is a plain basename link (same directory).
      expect(html).toContain('deep.slides.html');
      expect((await fetch(api(s.port, '/site/guides/deep.slides.html'))).status).toBe(200);
    } finally {
      await s.stop();
    }
  }, 30_000);

  it('serves the studio app at / (or the fallback page when assets are missing)', async () => {
    // chiltepin-studio ships built static assets; when its dist is present the
    // server must serve the real app, and degrade to a fallback page otherwise
    // — never a 500, and the API stays usable either way.
    const studioDist = resolve(
      import.meta.dirname,
      '../../node_modules/chiltepin-studio/dist/app/index.html',
    );
    const s = await startStudio();
    try {
      const res = await fetch(api(s.port, '/'));
      expect(res.status).toBe(200);
      const html = await res.text();
      expect(html.toLowerCase()).toContain('studio');
      if (existsSync(studioDist)) {
        // The built SPA, not the fallback: it loads its bundled script.
        expect(html).toContain('<script');
      }
      expect((await fetch(api(s.port, '/api/meta'))).status).toBe(200);
    } finally {
      await s.stop(); // stop() also asserts the clean SIGINT exit (code 0)
    }
  }, 20_000);
});

describe.skipIf(skipIfNotBuilt)('chiltepin studio — who it answers (built bin)', () => {
  it('refuses a Host header that is a DNS name: a rebinding page cannot read or write', async () => {
    const s = await startStudio();
    try {
      const evil = { Host: `evil.example:${s.port}` };
      for (const path of ['/api/meta', '/api/docs', '/api/doc/getting-started', '/', '/site/', '/__events']) {
        const res = await raw(s.port, { path, headers: evil });
        expect(res.status, `GET ${path}`).toBe(403);
        expect(res.body).not.toContain('Hello from the fixture');
      }
      const put = await raw(s.port, {
        method: 'PUT',
        path: '/api/doc/getting-started',
        headers: { ...evil, Origin: `http://evil.example:${s.port}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ source: 'overwritten\n' }),
      });
      expect(put.status).toBe(403);
      expect(readFileSync(join(s.tmp, 'docs', 'getting-started.md'), 'utf8')).toBe(FIXTURE_DOC);
    } finally {
      await s.stop();
    }
  }, 20_000);

  it('answers localhost, a .localhost name, and IP literals', async () => {
    const s = await startStudio();
    try {
      for (const host of [`localhost:${s.port}`, `app.localhost:${s.port}`, `127.0.0.1:${s.port}`, `[::1]:${s.port}`]) {
        const res = await raw(s.port, { path: '/api/meta', headers: { Host: host } });
        expect(res.status, `Host: ${host}`).toBe(200);
      }
    } finally {
      await s.stop();
    }
  }, 20_000);

  it('refuses a write whose Origin is not the studio page; accepts its own origin', async () => {
    const s = await startStudio();
    try {
      const host = `localhost:${s.port}`;
      const json = { Host: host, 'Content-Type': 'application/json' };
      const body = JSON.stringify({ source: FIXTURE_DOC + '\nEdited.\n', baseHash: sha256(FIXTURE_DOC) });
      for (const origin of ['https://evil.example', `http://localhost:${s.port + 1}`, 'null']) {
        const res = await raw(s.port, {
          method: 'PUT',
          path: '/api/doc/getting-started',
          headers: { ...json, Origin: origin },
          body,
        });
        expect(res.status, `Origin: ${origin}`).toBe(403);
      }
      expect(readFileSync(join(s.tmp, 'docs', 'getting-started.md'), 'utf8')).toBe(FIXTURE_DOC);

      const own = await raw(s.port, {
        method: 'PUT',
        path: '/api/doc/getting-started',
        headers: { ...json, Origin: `http://${host}` },
        body,
      });
      expect(own.status).toBe(200);
      expect(readFileSync(join(s.tmp, 'docs', 'getting-started.md'), 'utf8')).toBe(FIXTURE_DOC + '\nEdited.\n');
    } finally {
      await s.stop();
    }
  }, 20_000);

  it('refuses a body that is not application/json: a page cannot send one without a preflight', async () => {
    const s = await startStudio();
    try {
      // A cross-site form or a `text/plain` fetch needs no preflight. Neither
      // may reach the exporter (which starts Chromium) or write a doc.
      for (const type of ['text/plain', 'application/x-www-form-urlencoded', undefined]) {
        const headers: Record<string, string> = type !== undefined ? { 'Content-Type': type } : {};
        const exported = await raw(s.port, {
          method: 'POST',
          path: '/api/export/pdf',
          headers,
          body: JSON.stringify({ notHtml: true }),
        });
        expect(exported.status, `POST with ${String(type)}`).toBe(415);
        const put = await raw(s.port, {
          method: 'PUT',
          path: '/api/doc/getting-started',
          headers,
          body: JSON.stringify({ source: 'overwritten\n' }),
        });
        expect(put.status, `PUT with ${String(type)}`).toBe(415);
      }
      expect(readFileSync(join(s.tmp, 'docs', 'getting-started.md'), 'utf8')).toBe(FIXTURE_DOC);

      // A charset parameter is still JSON.
      const ok = await raw(s.port, {
        method: 'PUT',
        path: '/api/doc/getting-started',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify({ source: FIXTURE_DOC }),
      });
      expect(ok.status).toBe(200);
    } finally {
      await s.stop();
    }
  }, 20_000);

  it('does not follow a symlink out of the docs folder, for a read or a write', async () => {
    const secret = `top secret ${randomBytes(8).toString('hex')}`;
    const s = await startStudio({
      before: (tmp) => {
        mkdirSync(join(tmp, 'outside'));
        writeFileSync(join(tmp, 'outside', 'secret.md'), secret);
        symlinkSync(join(tmp, 'outside'), join(tmp, 'docs', 'link'));
      },
    });
    try {
      const read = await fetch(api(s.port, '/api/doc/link%2Fsecret'));
      expect(read.status).toBe(403);
      expect(await read.text()).not.toContain(secret);

      const write = await fetch(api(s.port, '/api/doc/link%2Fplanted'), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source: 'planted\n' }),
      });
      expect(write.status).toBe(403);
      expect(existsSync(join(s.tmp, 'outside', 'planted.md'))).toBe(false);
      expect(readFileSync(join(s.tmp, 'outside', 'secret.md'), 'utf8')).toBe(secret);
    } finally {
      await s.stop();
    }
  }, 20_000);
});

describe.skipIf(skipIfNotBuilt)('chiltepin studio — what it serves stays current (built bin)', () => {
  it('a UTF-8 byte order mark is not part of the source, and the hash agrees on read and save', async () => {
    const s = await startStudio({
      before: (tmp) => {
        writeFileSync(
          join(tmp, 'docs', 'bom.md'),
          Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(FIXTURE_DOC, 'utf8')]),
        );
      },
    });
    try {
      const got = (await (await fetch(api(s.port, '/api/doc/bom'))).json()) as { source: string; hash: string };
      expect(got.source).toBe(FIXTURE_DOC);
      expect(got.hash).toBe(sha256(FIXTURE_DOC));

      const edited = FIXTURE_DOC + '\nEdited.\n';
      const put = await fetch(api(s.port, '/api/doc/bom'), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source: edited, baseHash: got.hash }),
      });
      expect(put.status).toBe(200); // not a 409: the base hash is the one GET gave
      expect(readFileSync(join(s.tmp, 'docs', 'bom.md'), 'utf8')).toBe(edited);
    } finally {
      await s.stop();
    }
  }, 20_000);

  it('reads the config again when it changes: /api/meta and the built site follow', async () => {
    const s = await startStudio();
    try {
      const meta = async (): Promise<{ colorScheme: string }> =>
        (await (await fetch(api(s.port, '/api/meta'))).json()) as { colorScheme: string };
      // The stamp on <html>: the stylesheet names the attribute too.
      const LIGHT = /<html[^>]*data-theme="light"/;
      expect((await meta()).colorScheme).toBe('dark');
      expect(await (await fetch(api(s.port, '/site/getting-started.html'))).text()).not.toMatch(LIGHT);

      // Re-fire the write: one that races the watcher's arming can be missed.
      let n = 0;
      const after = await until(
        async () => {
          writeFileSync(
            join(s.tmp, 'chiltepin.config.json'),
            `{ "docsDir": "docs", "colorScheme": "light", "n": ${String((n += 1))} }\n`,
          );
          await new Promise((r) => setTimeout(r, 350));
          return meta();
        },
        (m) => m.colorScheme === 'light',
      );
      expect(after.colorScheme).toBe('light');
      const page = await until(
        async () => (await fetch(api(s.port, '/site/getting-started.html'))).text(),
        (html) => LIGHT.test(html),
      );
      expect(page).toMatch(LIGHT);
    } finally {
      await s.stop();
    }
  }, 30_000);

  it('the built site shows a save at once, with no wait for the file watcher', async () => {
    const s = await startStudio();
    try {
      // Prime the cache, then save through the API and read the page right away.
      await (await fetch(api(s.port, '/site/getting-started.html'))).text();
      const edited = FIXTURE_DOC + '\nSaved from the studio.\n';
      const put = await fetch(api(s.port, '/api/doc/getting-started'), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source: edited, baseHash: sha256(FIXTURE_DOC) }),
      });
      expect(put.status).toBe(200);
      const page = await (await fetch(api(s.port, '/site/getting-started.html'))).text();
      expect(page).toContain('Saved from the studio.');
    } finally {
      await s.stop();
    }
  }, 20_000);

  it('a project with no docs folder at startup: saves and outside edits still reach the site', async () => {
    const s = await startStudio({
      before: (tmp) => rmSync(join(tmp, 'docs'), { recursive: true, force: true }),
    });
    try {
      const save = async (slug: string, title: string): Promise<number> =>
        (
          await fetch(api(s.port, `/api/doc/${slug}`), {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ source: `\`\`\`meta\ntitle: ${title}\n\`\`\`\n` }),
          })
        ).status;
      const site = async (): Promise<string> => (await fetch(api(s.port, '/site/'))).text();

      expect(await save('first', 'First doc')).toBe(200);
      expect(await site()).toContain('First doc');
      expect(await save('second', 'Second doc')).toBe(200);
      expect(await site()).toContain('Second doc');

      // The watcher started when the folder appeared: an edit from outside shows too.
      let n = 0;
      const html = await until(
        async () => {
          writeFileSync(
            join(s.tmp, 'docs', 'third.md'),
            `\`\`\`meta\ntitle: Third doc\n\`\`\`\n\nEdit ${String((n += 1))}.\n`,
          );
          await new Promise((r) => setTimeout(r, 350));
          return site();
        },
        (page) => page.includes('Third doc'),
      );
      expect(html).toContain('Third doc');
    } finally {
      await s.stop();
    }
  }, 30_000);
});
