/**
 * Store behaviour: applyOp undo/redo + error handling, and the SSE →
 * conflict/refetch flows, with `fetch` stubbed to an in-memory server.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { insertBlock, parseDocument, removeSegment, replaceProse, templateBody } from 'chiltepin-core';
import { firstContentIndex } from '../lib/newDoc.js';
import { useStudio } from './store.js';

const DOC = '```meta\ntitle: T\n```\n\nHello prose.\n';

/** In-memory doc server backing the stubbed fetch. */
let server: { source: string; hash: string };
/** Version `/api/meta` reports (the stale-tab guard compares against it). */
let serverVersion = '1.0.0';

function stubFetch(): void {
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const json = (body: unknown, status = 200): Response =>
        new Response(JSON.stringify(body), { status });
      if (url === '/api/meta') {
        return Promise.resolve(json({ version: serverVersion, docsDir: 'docs' }));
      }
      if (url === '/api/docs') {
        return Promise.resolve(json([{ slug: 'guide', file: 'guide.md', title: 'T', mtimeMs: 1 }]));
      }
      if (url.startsWith('/api/doc/')) {
        if (init?.method === 'PUT') {
          const body = JSON.parse(String(init.body)) as { source: string; baseHash?: string };
          if (body.baseHash !== undefined && body.baseHash !== server.hash && !url.includes('force=1')) {
            return Promise.resolve(json({ currentHash: server.hash, currentSource: server.source }, 409));
          }
          server = { source: body.source, hash: `h-${server.hash}-next` };
          return Promise.resolve(json({ hash: server.hash, mtimeMs: 2 }));
        }
        return Promise.resolve(json({ source: server.source, hash: server.hash, mtimeMs: 1 }));
      }
      return Promise.resolve(json({}, 404));
    }),
  );
}

function resetStore(): void {
  useStudio.setState({
    meta: null,
    docs: [],
    currentSlug: 'guide',
    source: DOC,
    savedSource: DOC,
    baseHash: 'h1',
    dirty: false,
    review: null,
    reviewThen: null,
    pendingDelete: null,
    pendingImport: null,
    mode: 'home',
    saving: false,
    savedAt: null,
    autosave: false, // keep timers out of these tests
    selection: null,
    partSel: null,
    conflict: null,
    undoStack: [],
    redoStack: [],
    toasts: [],
    sheet: null,
    sheetDirty: false,
    sheetFresh: false,
    sheetReveal: null,
    proseDirty: false,
    refetchOwed: false,
    loaded: true,
    initialVersion: '1.0.0',
    updateAvailable: false,
  });
}

beforeEach(() => {
  server = { source: DOC, hash: 'h1' };
  serverVersion = '1.0.0';
  stubFetch();
  resetStore();
});

afterEach(() => vi.unstubAllGlobals());

async function flush(): Promise<void> {
  await new Promise((r) => setTimeout(r, 0));
}

describe('applyOp', () => {
  it('applies a pure op, marks dirty, and pushes an undo snapshot', () => {
    const ok = useStudio
      .getState()
      .applyOp((src, doc) => insertBlock(src, doc, 2, 'callout', templateBody('callout')));
    expect(ok).toBe(true);
    const s = useStudio.getState();
    expect(s.dirty).toBe(true);
    expect(s.source).toContain('```callout');
    expect(s.undoStack).toEqual([DOC]);
    expect(s.redoStack).toEqual([]);
  });

  it('a prose edit keeps inline styling byte for byte (the ProseEditor commit)', () => {
    const text = 'Ship ==today==: [Beta]{.pill .current} :rocket: [Esc]{.kbd}\n\\==not== and `:x:`.';
    const ok = useStudio.getState().applyOp((src, doc) => {
      const i = doc.segments.findIndex((seg) => seg.kind === 'markdown' && seg.text.includes('Hello prose.'));
      return replaceProse(src, doc, i, text);
    });
    expect(ok).toBe(true);
    expect(useStudio.getState().source).toContain(text);
    expect(useStudio.getState().source).not.toContain('Hello prose.');
  });

  it('catches a thrown RangeError and surfaces a toast instead of crashing', () => {
    const ok = useStudio.getState().applyOp((src, doc) => removeSegment(src, doc, 99));
    expect(ok).toBe(false);
    const s = useStudio.getState();
    expect(s.source).toBe(DOC); // untouched
    expect(s.dirty).toBe(false);
    expect(s.toasts.some((t) => t.tone === 'error')).toBe(true);
  });

  it('undo/redo walk the snapshot stacks', () => {
    const st = useStudio.getState();
    st.applyOp((src, doc) => removeSegment(src, doc, 1));
    const edited = useStudio.getState().source;
    expect(edited).not.toBe(DOC);
    useStudio.getState().undo();
    expect(useStudio.getState().source).toBe(DOC);
    expect(useStudio.getState().redoStack).toEqual([edited]);
    useStudio.getState().redo();
    expect(useStudio.getState().source).toBe(edited);
  });
});

describe('handleServerEvent (fs)', () => {
  it('own echo: leaves the doc alone', async () => {
    useStudio.getState().handleServerEvent({ type: 'fs', slug: 'guide', hash: 'h1' });
    await flush();
    const s = useStudio.getState();
    expect(s.source).toBe(DOC);
    expect(s.conflict).toBeNull();
  });

  it('foreign change on a clean doc: silent refetch + repaint', async () => {
    server = { source: DOC + '\nMore.\n', hash: 'h2' };
    useStudio.getState().handleServerEvent({ type: 'fs', slug: 'guide', hash: 'h2' });
    await flush();
    const s = useStudio.getState();
    expect(s.source).toBe(server.source);
    expect(s.baseHash).toBe('h2');
    expect(s.dirty).toBe(false);
    expect(s.conflict).toBeNull();
  });

  it('foreign change under local edits: sets conflict with their content', async () => {
    useStudio.setState({ dirty: true, source: DOC + '\nMine.\n' });
    server = { source: DOC + '\nTheirs.\n', hash: 'h2' };
    useStudio.getState().handleServerEvent({ type: 'fs', slug: 'guide', hash: 'h2' });
    await flush();
    const s = useStudio.getState();
    expect(s.conflict).toEqual({ currentHash: 'h2', currentSource: DOC + '\nTheirs.\n' });
    expect(s.source).toBe(DOC + '\nMine.\n'); // local edits preserved
  });

  it('other slug: only the doc list refreshes', async () => {
    useStudio.setState({ dirty: true });
    server = { source: 'x', hash: 'hX' };
    useStudio.getState().handleServerEvent({ type: 'fs', slug: 'other', hash: 'hX' });
    await flush();
    const s = useStudio.getState();
    expect(s.source).toBe(DOC);
    expect(s.conflict).toBeNull();
    expect(s.docs.length).toBe(1);
  });

  it('resolveConflict(theirs) adopts disk content and clears dirty', () => {
    useStudio.setState({
      dirty: true,
      conflict: { currentHash: 'h9', currentSource: 'their source' },
    });
    useStudio.getState().resolveConflict('theirs');
    const s = useStudio.getState();
    expect(s.source).toBe('their source');
    expect(s.baseHash).toBe('h9');
    expect(s.dirty).toBe(false);
    expect(s.conflict).toBeNull();
    expect(s.undoStack.length).toBe(1); // old local source is undoable
  });
});

describe('edit sheet draft flow', () => {
  const BLOCK_DOC = DOC + '\n```callout\ntone: note\ntitle: Hi\n```\n';

  beforeEach(() => {
    server = { source: BLOCK_DOC, hash: 'h1' };
    useStudio.setState({ source: BLOCK_DOC, baseHash: 'h1' });
  });

  it('openSheet selects the block; commitSheet applies ONE op and closes', () => {
    useStudio.getState().openSheet(2);
    expect(useStudio.getState().sheet).toBe(2);
    expect(useStudio.getState().selection).toBe(2);
    const ok = useStudio.getState().commitSheet('tone: tip\ntitle: Bye');
    expect(ok).toBe(true);
    const s = useStudio.getState();
    expect(s.sheet).toBeNull();
    expect(s.sheetDirty).toBe(false);
    expect(s.source).toContain('tone: tip');
    expect(s.source).not.toContain('title: Hi');
    expect(s.undoStack).toEqual([BLOCK_DOC]); // exactly one undo step
    expect(s.dirty).toBe(true);
  });

  it('a foreign fs change while the sheet draft is dirty does NOT clobber the doc', async () => {
    useStudio.getState().openSheet(2);
    useStudio.getState().setSheetDirty(true);
    server = { source: BLOCK_DOC + '\nTheirs.\n', hash: 'h2' };
    useStudio.getState().handleServerEvent({ type: 'fs', slug: 'guide', hash: 'h2' });
    await flush();
    const s = useStudio.getState();
    expect(s.source).toBe(BLOCK_DOC); // draft kept the doc hostage
    expect(s.baseHash).toBe('h1'); // stale base → Done's save will 409 → conflict flow
    expect(s.conflict).toBeNull();
  });

  it('a foreign fs change while the sheet is open but pristine refetches silently', async () => {
    useStudio.getState().openSheet(2);
    server = { source: BLOCK_DOC + '\nTheirs.\n', hash: 'h2' };
    useStudio.getState().handleServerEvent({ type: 'fs', slug: 'guide', hash: 'h2' });
    await flush();
    const s = useStudio.getState();
    expect(s.source).toBe(BLOCK_DOC + '\nTheirs.\n');
    expect(s.baseHash).toBe('h2');
  });

  it('commitSheet on a vanished block fails with a toast, not a crash', () => {
    useStudio.setState({ sheet: 99 });
    const ok = useStudio.getState().commitSheet('tone: tip');
    expect(ok).toBe(false);
    expect(useStudio.getState().source).toBe(BLOCK_DOC);
    expect(useStudio.getState().toasts.some((t) => t.tone === 'error')).toBe(true);
  });

  it('openDoc resets any open sheet', async () => {
    useStudio.getState().openSheet(2);
    useStudio.getState().setSheetDirty(true);
    await useStudio.getState().openDoc('guide');
    expect(useStudio.getState().sheet).toBeNull();
    expect(useStudio.getState().sheetDirty).toBe(false);
  });
});

describe('part selection lifecycle', () => {
  it('setPartSel stores it; selecting a DIFFERENT block clears it', () => {
    useStudio.getState().select(1);
    useStudio.getState().setPartSel({ seg: 1, path: 'actors.0' });
    expect(useStudio.getState().partSel).toEqual({ seg: 1, path: 'actors.0' });
    // Re-selecting the SAME block keeps it (part clicks re-select the block).
    useStudio.getState().select(1);
    expect(useStudio.getState().partSel).not.toBeNull();
    useStudio.getState().select(2);
    expect(useStudio.getState().partSel).toBeNull();
  });

  it('deselecting, opening the sheet, and undo all clear it', () => {
    useStudio.getState().select(1);
    useStudio.getState().setPartSel({ seg: 1, path: 'actors.0' });
    useStudio.getState().select(null);
    expect(useStudio.getState().partSel).toBeNull();

    useStudio.getState().select(1);
    useStudio.getState().setPartSel({ seg: 1, path: 'actors.0' });
    useStudio.getState().openSheet(1);
    expect(useStudio.getState().partSel).toBeNull();
    useStudio.getState().closeSheet();

    useStudio.setState({ undoStack: ['old source'], partSel: { seg: 1, path: 'actors.0' } });
    useStudio.getState().undo();
    expect(useStudio.getState().partSel).toBeNull();
  });
});

describe('moveBlock (meta lock)', () => {
  // segments: 0 = meta, 1 = prose, 2 = callout
  const BLOCK_DOC = DOC + '\n```callout\ntone: note\ntitle: Hi\n```\n';

  beforeEach(() => {
    useStudio.setState({ source: BLOCK_DOC });
  });

  it('refuses to move the meta cover', () => {
    expect(useStudio.getState().moveBlock(0, 3)).toBe(false);
    const s = useStudio.getState();
    expect(s.source).toBe(BLOCK_DOC);
    expect(s.dirty).toBe(false);
    expect(s.undoStack).toEqual([]);
  });

  it('refuses to move any block above the meta cover', () => {
    expect(useStudio.getState().moveBlock(2, 0)).toBe(false);
    expect(useStudio.getState().source).toBe(BLOCK_DOC);
    expect(useStudio.getState().undoStack).toEqual([]);
  });

  it('moves blocks normally below the cover (one undo step, selection follows)', () => {
    expect(useStudio.getState().moveBlock(2, 1)).toBe(true);
    const s = useStudio.getState();
    expect(s.source).not.toBe(BLOCK_DOC);
    expect(s.source.indexOf('```callout')).toBeLessThan(s.source.indexOf('Hello prose.'));
    expect(s.source.indexOf('```meta')).toBe(0);
    expect(s.selection).toBe(1);
    expect(s.undoStack).toEqual([BLOCK_DOC]);
  });

  it('rejects no-op moves without touching the undo stack', () => {
    expect(useStudio.getState().moveBlock(2, 2)).toBe(false);
    expect(useStudio.getState().moveBlock(2, 3)).toBe(false);
    expect(useStudio.getState().undoStack).toEqual([]);
  });
});

describe('checkVersion (stale-tab guard)', () => {
  it('flags updateAvailable when the server version moved on', async () => {
    serverVersion = '1.1.0';
    await useStudio.getState().checkVersion();
    expect(useStudio.getState().updateAvailable).toBe(true);
  });

  it('stays quiet on the same version', async () => {
    await useStudio.getState().checkVersion();
    expect(useStudio.getState().updateAvailable).toBe(false);
  });

  it('does nothing before init recorded a baseline', async () => {
    useStudio.setState({ initialVersion: null });
    serverVersion = '9.9.9';
    await useStudio.getState().checkVersion();
    expect(useStudio.getState().updateAvailable).toBe(false);
  });

  it('survives a fetch failure (offline focus event)', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('down'))));
    await useStudio.getState().checkVersion();
    expect(useStudio.getState().updateAvailable).toBe(false);
  });
});

describe('review-before-write (autosave off)', () => {
  const EDITED = DOC + '\nAn edit.\n';

  beforeEach(() => {
    useStudio.setState({ source: EDITED, dirty: true });
  });

  it('save() routes to the review instead of writing', async () => {
    await useStudio.getState().save();
    const s = useStudio.getState();
    expect(s.review).toBe('save');
    expect(s.dirty).toBe(true);
    expect(s.saving).toBe(false);
    expect(server.source).toBe(DOC); // nothing hit the disk
  });

  it('applyReview writes through the normal save path and clears state', async () => {
    await useStudio.getState().save();
    await useStudio.getState().applyReview();
    const s = useStudio.getState();
    expect(s.review).toBeNull();
    expect(s.dirty).toBe(false);
    expect(s.savedSource).toBe(EDITED);
    expect(s.baseHash).toBe(server.hash);
    expect(server.source).toBe(EDITED);
  });

  it('cancelReview keeps the doc dirty and the file untouched', async () => {
    await useStudio.getState().save();
    useStudio.getState().cancelReview();
    const s = useStudio.getState();
    expect(s.review).toBeNull();
    expect(s.dirty).toBe(true);
    expect(server.source).toBe(DOC);
  });

  it('a stale base still 409s into the conflict flow on Apply', async () => {
    useStudio.setState({ baseHash: 'stale' });
    await useStudio.getState().save();
    await useStudio.getState().applyReview();
    const s = useStudio.getState();
    expect(s.conflict).toEqual({ currentHash: 'h1', currentSource: DOC });
    expect(server.source).toBe(DOC);
  });

  it('save(force) bypasses the review (conflict "keep mine" path)', async () => {
    await useStudio.getState().save(true);
    expect(useStudio.getState().review).toBeNull();
    expect(server.source).toBe(EDITED);
  });

  it('REGRESSION: with autosave ON, save() writes instantly and never sets review', async () => {
    useStudio.setState({ autosave: true });
    await useStudio.getState().save();
    const s = useStudio.getState();
    expect(s.review).toBeNull();
    expect(s.dirty).toBe(false);
    expect(server.source).toBe(EDITED);
  });

  it('re-enabling autosave while dirty routes through the review; Apply commits both', async () => {
    useStudio.getState().setAutosave(true);
    let s = useStudio.getState();
    expect(s.review).toBe('enable-autosave');
    expect(s.autosave).toBe(false); // the toggle only commits on Apply
    expect(server.source).toBe(DOC);
    await useStudio.getState().applyReview();
    s = useStudio.getState();
    expect(s.autosave).toBe(true);
    expect(s.review).toBeNull();
    expect(server.source).toBe(EDITED);
  });

  it('cancelling the autosave re-enable leaves the toggle OFF and writes nothing', () => {
    useStudio.getState().setAutosave(true);
    useStudio.getState().cancelReview();
    const s = useStudio.getState();
    expect(s.autosave).toBe(false);
    expect(s.dirty).toBe(true);
    expect(server.source).toBe(DOC);
  });

  it('re-enabling autosave on a CLEAN doc flips the toggle directly', () => {
    useStudio.setState({ source: DOC, dirty: false });
    useStudio.getState().setAutosave(true);
    expect(useStudio.getState().autosave).toBe(true);
    expect(useStudio.getState().review).toBeNull();
  });

  it('asking again for the doc under review keeps its edits — nothing is refetched over them', async () => {
    await useStudio.getState().save();
    expect(useStudio.getState().review).toBe('save');
    await useStudio.getState().openDoc('guide');
    const s = useStudio.getState();
    expect(s.review).toBe('save');
    expect(s.source).toBe(EDITED);
    expect(s.dirty).toBe(true);
    expect(s.savedSource).toBe(DOC);
  });

  it('openDoc drops a review left over a clean doc', async () => {
    useStudio.setState({ source: DOC, dirty: false, review: 'save' });
    await useStudio.getState().openDoc('guide');
    const s = useStudio.getState();
    expect(s.review).toBeNull();
    expect(s.savedSource).toBe(DOC);
  });
});

describe('pending delete confirm', () => {
  it('confirmDelete runs the armed closure exactly once and clears', () => {
    const run = vi.fn();
    useStudio.getState().requestDelete({ label: 'Alpha', anchor: { x: 1, y: 2 }, run });
    expect(useStudio.getState().pendingDelete?.label).toBe('Alpha');
    useStudio.getState().confirmDelete();
    expect(run).toHaveBeenCalledTimes(1);
    expect(useStudio.getState().pendingDelete).toBeNull();
    useStudio.getState().confirmDelete(); // idempotent when nothing is pending
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('cancelDelete clears without running', () => {
    const run = vi.fn();
    useStudio.getState().requestDelete({ label: 'Alpha', anchor: { x: 1, y: 2 }, run });
    useStudio.getState().cancelDelete();
    expect(run).not.toHaveBeenCalled();
    expect(useStudio.getState().pendingDelete).toBeNull();
  });
});

describe('handleServerEvent (meta)', () => {
  it('refetches meta and flags a stale tab when the server version moved on', async () => {
    serverVersion = '2.0.0';
    useStudio.getState().handleServerEvent({ type: 'meta' });
    await flush();
    const s = useStudio.getState();
    expect(s.meta?.version).toBe('2.0.0');
    expect(s.updateAvailable).toBe(true);
  });

  it('a meta event with the same version stays quiet', async () => {
    useStudio.getState().handleServerEvent({ type: 'meta' });
    await flush();
    const s = useStudio.getState();
    expect(s.meta?.version).toBe('1.0.0');
    expect(s.updateAvailable).toBe(false);
    expect(s.toasts).toHaveLength(0);
  });
});

describe('mode switching', () => {
  it('defaults to edit and switches surfaces without touching edit state', () => {
    const s = useStudio.getState();
    expect(s.mode).toBe('home');
    s.applyOp((src, d) => insertBlock(src, d, d.segments.length, 'callout', templateBody('callout')), 1);
    const dirtySource = useStudio.getState().source;
    useStudio.getState().setMode('present');
    expect(useStudio.getState().mode).toBe('present');
    expect(useStudio.getState().source).toBe(dirtySource);
    expect(useStudio.getState().dirty).toBe(true);
    expect(useStudio.getState().selection).toBe(1); // editor state preserved
    useStudio.getState().setMode('edit');
    expect(useStudio.getState().selection).toBe(1);
  });

  it('closes the sheet via its cancel path (draft, no data loss) on switch', () => {
    useStudio.getState().openSheet(1);
    useStudio.getState().setSheetDirty(true);
    const before = useStudio.getState().source;
    useStudio.getState().setMode('present');
    const s = useStudio.getState();
    expect(s.sheet).toBeNull();
    expect(s.sheetDirty).toBe(false);
    expect(s.source).toBe(before); // nothing committed
  });

  it('dismisses an open review and a pending delete on switch', () => {
    useStudio.setState({ review: 'save' });
    useStudio.getState().requestDelete({ label: 'x', anchor: { x: 0, y: 0 }, run: () => {} });
    useStudio.getState().setMode('present');
    expect(useStudio.getState().review).toBeNull();
    expect(useStudio.getState().pendingDelete).toBeNull();
    expect(useStudio.getState().dirty).toBe(false); // review cancel: nothing written
  });

  it('drops part selection when leaving edit', () => {
    useStudio.getState().select(1);
    useStudio.getState().setPartSel({ seg: 1, path: 'p0' });
    useStudio.getState().setMode('present');
    expect(useStudio.getState().partSel).toBeNull();
  });
});

/**
 * `?template=<name>` used to boot Studio into a pre-built document. There
 * are no document templates now; an old link must still boot cleanly.
 */
describe('init with a stale ?template= link', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    stubFetch();
  });

  it('ignores the query: no doc is created, no error is shown', async () => {
    vi.stubGlobal('window', {
      location: {
        href: 'https://studio.chiltepin.dev/?template=adr',
        search: '?template=adr',
        pathname: '/',
      },
      history: { replaceState: vi.fn() },
    });
    useStudio.setState({ currentSlug: null, mode: 'home', toasts: [] });
    await useStudio.getState().init();

    const s = useStudio.getState();
    expect(s.loaded).toBe(true);
    expect(s.currentSlug).toBe('guide');
    expect(s.mode).toBe('home');
    expect(s.docs.some((d) => d.slug === 'adr')).toBe(false);
    expect(s.toasts).toEqual([]);
  });
});

describe('newDoc', () => {
  it('a blank doc opens the cover editor in fresh mode', async () => {
    await useStudio.getState().newDoc('fresh-blank');
    const s = useStudio.getState();
    expect(s.currentSlug).toBe('fresh-blank');
    expect(s.sheet).toBe(0);
    expect(s.sheetFresh).toBe(true);
  });

  it('resolves true when the doc is created', async () => {
    expect(await useStudio.getState().newDoc('made-once')).toBe(true);
  });

  it('opens the new doc on the canvas, whatever view it was created from', async () => {
    for (const from of ['home', 'present'] as const) {
      useStudio.setState({ mode: from });
      await useStudio.getState().newDoc(`from-${from}`);
      const s = useStudio.getState();
      expect(s.mode, from).toBe('edit');
      expect(s.sheet, from).toBe(0); // the cover editor, over its own doc
    }
  });

  it('resolves false and says why when the name is taken, so the dialog stays open', async () => {
    // The file bridge answers a create over an existing file with 409.
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          new Response(JSON.stringify({ currentHash: 'h9', currentSource: 'x' }), { status: 409 }),
        ),
      ),
    );
    expect(await useStudio.getState().newDoc('guide')).toBe(false);
    const s = useStudio.getState();
    expect(s.toasts.some((t) => t.message.includes('already exists'))).toBe(true);
    expect(s.currentSlug).toBe('guide'); // nothing was opened
    expect(s.sheet).toBeNull();
  });

  it('resolves false when the write fails', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('offline'))));
    expect(await useStudio.getState().newDoc('unreachable')).toBe(false);
    expect(useStudio.getState().toasts.some((t) => t.message.includes('offline'))).toBe(true);
  });

  it('a doc created from a source opens its FIRST content block in the Edit Sheet', async () => {
    // The import path (an OpenAPI spec) hands newDoc a whole document.
    const source =
      '```meta\ntitle: Orders API\n```\n\n## Routes\n\n```table\ncolumns: [Route, Does]\nrows:\n  - ["GET /orders", "Lists orders"]\n```\n';
    await useStudio.getState().newDoc('api/orders', source);
    const s = useStudio.getState();
    expect(s.currentSlug).toBe('api/orders');
    expect(s.source).toBe(source);
    expect(s.sheet).toBe(firstContentIndex(source, 'api/orders'));
    expect(s.sheet).toBeGreaterThan(0);
    expect(s.selection).toBe(s.sheet);
    expect(s.sheetFresh).toBe(true);
  });
});

describe('insert picker', () => {
  it('openPicker closes transient chrome via cancel paths', () => {
    useStudio.setState({ sheet: 2, sheetDirty: true, sheetFresh: true, review: 'save' });
    useStudio.getState().openPicker({ view: 'compact', index: 3, anchor: { x: 10, y: 20 } });
    const s = useStudio.getState();
    expect(s.picker).toEqual({ view: 'compact', index: 3, anchor: { x: 10, y: 20 } });
    expect(s.sheet).toBeNull();
    expect(s.sheetDirty).toBe(false);
    expect(s.sheetFresh).toBe(false);
    expect(s.review).toBeNull();
    expect(s.source).toBe(DOC); // the discarded draft never touched the doc
  });

  it('openPicker defaults: centered compact with a derived insert index', () => {
    useStudio.getState().openPicker();
    expect(useStudio.getState().picker).toEqual({ view: 'compact', index: null, anchor: null });
  });

  it('openLibrary is the picker straight into browse view', () => {
    useStudio.getState().openLibrary();
    expect(useStudio.getState().picker).toEqual({ view: 'browse', index: null, anchor: null });
  });

  it('expandPicker goes compact → browse in place, keeping the pinned index', () => {
    useStudio.setState({ picker: { view: 'compact', index: 3, anchor: { x: 10, y: 20 } } });
    useStudio.getState().expandPicker();
    expect(useStudio.getState().picker).toEqual({ view: 'browse', index: 3, anchor: null });
    // Already browse (or closed): a no-op.
    useStudio.getState().expandPicker();
    expect(useStudio.getState().picker).toEqual({ view: 'browse', index: 3, anchor: null });
    useStudio.setState({ picker: null });
    useStudio.getState().expandPicker();
    expect(useStudio.getState().picker).toBeNull();
  });

  it('closePicker drops the state and nothing else', () => {
    useStudio.setState({
      picker: { view: 'browse', index: null, anchor: null },
      selection: 1,
      mode: 'present',
    });
    useStudio.getState().closePicker();
    const s = useStudio.getState();
    expect(s.picker).toBeNull();
    expect(s.selection).toBe(1);
    expect(s.mode).toBe('present');
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
 * A multi-doc disk behind the stubbed fetch, with the file bridge's own PUT
 * rules (`packages/cli/src/commands/studio.ts`): a stale `baseHash` answers
 * 409 with the current content; a save to a file that is gone answers 409
 * with an `error` and NO content; `?force=1` writes either way.
 * ──────────────────────────────────────────────────────────────────────────── */

const hashOf = (source: string): string => {
  let h = 0;
  for (let i = 0; i < source.length; i++) h = (h * 31 + source.charCodeAt(i)) | 0;
  return `h${source.length}_${h}`;
};

interface Disk {
  readonly files: Map<string, string>;
  /** Every write that landed, in order. */
  readonly puts: Array<{ slug: string; source: string; force: boolean }>;
  /** Every doc read, in order. */
  readonly gets: string[];
  /** The next PUT answers with this HTTP status instead of writing. */
  failNextPut: (status: number) => void;
  /** PUTs wait until the returned function is called. */
  holdPuts: () => () => void;
  /** GETs of `slug` wait until the returned function is called. */
  holdGet: (slug: string) => () => void;
}

function stubDisk(initial: Record<string, string>): Disk {
  const files = new Map(Object.entries(initial));
  const puts: Disk['puts'] = [];
  const gets: string[] = [];
  let failPut: number | null = null;
  let putGate: Promise<void> = Promise.resolve();
  const getGates = new Map<string, Promise<void>>();
  const json = (body: unknown, status = 200): Response =>
    new Response(JSON.stringify(body), { status });

  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const url = String(input);
      if (url === '/api/meta') return json({ version: '1.0.0', docsDir: 'docs' });
      if (url === '/api/docs') {
        return json([...files.keys()].map((slug) => ({ slug, file: `${slug}.md`, title: slug, mtimeMs: 1 })));
      }
      const m = /^\/api\/doc\/([^?]+)(\?force=1)?$/.exec(url);
      if (m === null) return json({}, 404);
      const slug = decodeURIComponent(m[1] ?? '');
      const force = m[2] !== undefined;
      if (init?.method === 'PUT') {
        await putGate;
        if (failPut !== null) {
          const status = failPut;
          failPut = null;
          return json({ error: 'boom' }, status);
        }
        const body = JSON.parse(String(init.body)) as { source: string; baseHash?: string };
        const current = files.get(slug);
        if (current !== undefined) {
          if (body.baseHash !== undefined && body.baseHash !== hashOf(current) && !force) {
            return json({ currentHash: hashOf(current), currentSource: current }, 409);
          }
        } else if (body.baseHash !== undefined && !force) {
          return json({ error: 'file no longer exists on disk (use ?force=1 to recreate)' }, 409);
        }
        files.set(slug, body.source);
        puts.push({ slug, source: body.source, force });
        return json({ hash: hashOf(body.source), mtimeMs: 2 });
      }
      gets.push(slug);
      await (getGates.get(slug) ?? Promise.resolve());
      const current = files.get(slug);
      if (current === undefined) return json({ error: 'document not found' }, 404);
      return json({ source: current, hash: hashOf(current), mtimeMs: 1 });
    }),
  );

  const gate = (): { wait: Promise<void>; open: () => void } => {
    let open = (): void => {};
    const wait = new Promise<void>((resolve) => {
      open = resolve;
    });
    return { wait, open };
  };
  return {
    files,
    puts,
    gets,
    failNextPut: (status) => {
      failPut = status;
    },
    holdPuts: () => {
      const g = gate();
      putGate = g.wait;
      return g.open;
    },
    holdGet: (slug) => {
      const g = gate();
      getGates.set(slug, g.wait);
      return g.open;
    },
  };
}

const A = '```meta\ntitle: A\n```\n\nPara of A.\n';
const B = '```meta\ntitle: B\n```\n\nPara of B.\n';
const A_EDITED = `${A}\nMine.\n`;

/** Opens doc `a` from the disk and makes one unsaved edit to it. */
async function openAndEditA(): Promise<void> {
  useStudio.setState({ currentSlug: null, source: '', savedSource: '', baseHash: null });
  await useStudio.getState().openDoc('a');
  useStudio.getState().applyOp((src) => `${src}\nMine.\n`);
  expect(useStudio.getState().source).toBe(A_EDITED);
  expect(useStudio.getState().dirty).toBe(true);
}

describe('leaving a doc with unsaved edits — autosave ON', () => {
  let disk: Disk;

  beforeEach(async () => {
    disk = stubDisk({ a: A, b: B });
    useStudio.setState({ autosave: true });
    await openAndEditA();
  });

  it('saves the open doc before it opens another', async () => {
    await useStudio.getState().openDoc('b');
    expect(disk.puts).toEqual([{ slug: 'a', source: A_EDITED, force: false }]);
    expect(disk.files.get('a')).toBe(A_EDITED); // the edit reached the disk
    const s = useStudio.getState();
    expect(s.currentSlug).toBe('b');
    expect(s.source).toBe(B);
    expect(s.dirty).toBe(false);
  });

  it('stays on the doc, edits intact, with a toast when that save fails', async () => {
    disk.failNextPut(500);
    await useStudio.getState().openDoc('b');
    const s = useStudio.getState();
    expect(s.currentSlug).toBe('a');
    expect(s.source).toBe(A_EDITED);
    expect(s.dirty).toBe(true);
    expect(s.toasts.some((t) => t.tone === 'error' && t.message.startsWith('Save failed'))).toBe(true);
    expect(disk.gets).toEqual(['a']); // b was never fetched
  });

  it('stays on the doc and says so when that save conflicts', async () => {
    disk.files.set('a', `${A}\nTheirs.\n`);
    await useStudio.getState().openDoc('b');
    const s = useStudio.getState();
    expect(s.currentSlug).toBe('a');
    expect(s.source).toBe(A_EDITED);
    expect(s.conflict).toEqual({ currentHash: hashOf(`${A}\nTheirs.\n`), currentSource: `${A}\nTheirs.\n` });
    expect(s.toasts.some((t) => t.message === 'a changed on disk. Pick a version in the banner first.')).toBe(true);
  });

  it('refuses to leave a doc whose conflict is unresolved', async () => {
    useStudio.setState({ conflict: { currentHash: 'x', currentSource: 'theirs' } });
    await useStudio.getState().openDoc('b');
    expect(useStudio.getState().currentSlug).toBe('a');
    expect(disk.puts).toEqual([]);
    expect(useStudio.getState().toasts.some((t) => t.message.includes('banner'))).toBe(true);
  });

  it('waits for a save already on the wire instead of racing it', async () => {
    const release = disk.holdPuts();
    const saving = useStudio.getState().save();
    const switching = useStudio.getState().openDoc('b');
    await flush();
    expect(useStudio.getState().currentSlug).toBe('a'); // still waiting
    release();
    await Promise.all([saving, switching]);
    expect(disk.puts).toHaveLength(1);
    expect(disk.files.get('a')).toBe(A_EDITED);
    expect(useStudio.getState().currentSlug).toBe('b');
  });

  it('asking for the doc already open fetches nothing and keeps edits and undo', async () => {
    const gets = disk.gets.length;
    await useStudio.getState().openDoc('a');
    const s = useStudio.getState();
    expect(disk.gets.length).toBe(gets);
    expect(s.source).toBe(A_EDITED);
    expect(s.dirty).toBe(true);
    expect(s.undoStack).toEqual([A]);
  });

  it('newDoc saves the open doc first too', async () => {
    expect(await useStudio.getState().newDoc('c')).toBe(true);
    expect(disk.puts.map((p) => p.slug)).toEqual(['a', 'c']);
    expect(disk.files.get('a')).toBe(A_EDITED);
    expect(useStudio.getState().currentSlug).toBe('c');
  });

  it('newDoc creates nothing when the open doc could not be saved', async () => {
    disk.failNextPut(500);
    expect(await useStudio.getState().newDoc('c')).toBe(false);
    expect(disk.files.has('c')).toBe(false);
    expect(useStudio.getState().currentSlug).toBe('a');
    expect(useStudio.getState().source).toBe(A_EDITED);
  });
});

describe('leaving a doc with unsaved edits — autosave OFF', () => {
  let disk: Disk;

  beforeEach(async () => {
    disk = stubDisk({ a: A, b: B });
    await openAndEditA(); // resetStore left autosave off
  });

  it('opens the review and remembers where the author was going', async () => {
    void useStudio.getState().openDoc('b');
    await flush();
    const s = useStudio.getState();
    expect(s.review).toBe('save');
    expect(s.reviewThen).toBe('b');
    expect(s.currentSlug).toBe('a');
    expect(disk.puts).toEqual([]); // nothing written unseen
  });

  it('Apply saves, then completes the switch', async () => {
    const switching = useStudio.getState().openDoc('b');
    await flush();
    await useStudio.getState().applyReview();
    await switching;
    expect(disk.files.get('a')).toBe(A_EDITED);
    const s = useStudio.getState();
    expect(s.currentSlug).toBe('b');
    expect(s.review).toBeNull();
  });

  it('Cancel stays put: same doc, same edits, nothing written', async () => {
    const switching = useStudio.getState().openDoc('b');
    await flush();
    useStudio.getState().cancelReview();
    await switching; // the switch settles — it does not hang
    const s = useStudio.getState();
    expect(s.currentSlug).toBe('a');
    expect(s.source).toBe(A_EDITED);
    expect(s.dirty).toBe(true);
    expect(disk.puts).toEqual([]);
    expect(disk.gets).toEqual(['a']);
  });

  it('Apply into a conflict stays put too', async () => {
    disk.files.set('a', `${A}\nTheirs.\n`);
    const switching = useStudio.getState().openDoc('b');
    await flush();
    await useStudio.getState().applyReview();
    await switching;
    const s = useStudio.getState();
    expect(s.currentSlug).toBe('a');
    expect(s.conflict).not.toBeNull();
    expect(s.source).toBe(A_EDITED);
  });

  it('a plain ⌘S review carries no pending switch', async () => {
    void useStudio.getState().openDoc('b');
    await flush();
    useStudio.getState().cancelReview();
    await useStudio.getState().save();
    expect(useStudio.getState().review).toBe('save');
    expect(useStudio.getState().reviewThen).toBeNull();
  });

  it('newDoc waits on the review: Cancel resolves false and creates nothing', async () => {
    const creating = useStudio.getState().newDoc('c');
    await flush();
    expect(useStudio.getState().review).toBe('save');
    expect(useStudio.getState().reviewThen).toBe('c');
    useStudio.getState().cancelReview();
    expect(await creating).toBe(false);
    expect(disk.files.has('c')).toBe(false);
  });

  it('newDoc waits on the review: Apply saves, then creates', async () => {
    const creating = useStudio.getState().newDoc('c');
    await flush();
    await useStudio.getState().applyReview();
    expect(await creating).toBe(true);
    expect(disk.files.get('a')).toBe(A_EDITED);
    expect(useStudio.getState().currentSlug).toBe('c');
  });
});

describe('showDoc — a doc the author picked', () => {
  let disk: Disk;

  beforeEach(() => {
    disk = stubDisk({ a: A, b: B });
    useStudio.setState({ currentSlug: null, source: '', savedSource: '', baseHash: null, mode: 'home' });
  });

  it('opens the doc and shows the canvas', async () => {
    await useStudio.getState().showDoc('b');
    expect(useStudio.getState().currentSlug).toBe('b');
    expect(useStudio.getState().mode).toBe('edit');
  });

  it('brings the already-open doc forward with its unsaved edits (the library card bug)', async () => {
    await openAndEditA();
    useStudio.getState().setMode('home');
    const gets = disk.gets.length;
    await useStudio.getState().showDoc('a');
    const s = useStudio.getState();
    expect(s.mode).toBe('edit');
    expect(s.source).toBe(A_EDITED); // not refetched over
    expect(s.dirty).toBe(true);
    expect(s.undoStack).toEqual([A]);
    expect(disk.gets.length).toBe(gets);
  });

  it('stays in the view it was called from when the switch is refused', async () => {
    await openAndEditA();
    useStudio.getState().setMode('home');
    const showing = useStudio.getState().showDoc('b'); // autosave off → review
    await flush();
    useStudio.getState().cancelReview();
    await showing;
    expect(useStudio.getState().mode).toBe('home');
    expect(useStudio.getState().currentSlug).toBe('a');
  });

  it('the last doc asked for wins, whatever order the answers come in', async () => {
    const releaseA = disk.holdGet('a');
    const first = useStudio.getState().openDoc('a'); // slow
    await flush();
    expect(disk.gets).toEqual(['a']); // its read is on the wire
    const second = useStudio.getState().openDoc('b'); // fast
    await second;
    expect(useStudio.getState().currentSlug).toBe('b');
    releaseA();
    await first;
    expect(useStudio.getState().currentSlug).toBe('b'); // a's late answer is dropped
    expect(useStudio.getState().source).toBe(B);
  });

  it('an open asked for twice in one breath only fetches the second', async () => {
    const first = useStudio.getState().openDoc('a');
    const second = useStudio.getState().openDoc('b');
    await Promise.all([first, second]);
    expect(disk.gets).toEqual(['b']);
    expect(useStudio.getState().currentSlug).toBe('b');
  });
});

describe('the open doc is deleted or renamed on disk', () => {
  let disk: Disk;

  beforeEach(async () => {
    disk = stubDisk({ a: A, b: B });
    useStudio.setState({ autosave: true, mode: 'edit' });
    await openAndEditA();
    disk.files.delete('a');
  });

  it('a save reports it as a conflict of its own kind — the source is never undefined', async () => {
    await useStudio.getState().save();
    const s = useStudio.getState();
    expect(s.conflict).toEqual({ deleted: true });
    expect(s.source).toBe(A_EDITED);
    expect(s.dirty).toBe(true);
  });

  it('"Recreate file" writes the editor’s text back with a forced save', async () => {
    await useStudio.getState().save();
    useStudio.getState().resolveConflict('mine');
    await flush();
    expect(disk.puts).toEqual([{ slug: 'a', source: A_EDITED, force: true }]);
    const s = useStudio.getState();
    expect(s.conflict).toBeNull();
    expect(s.dirty).toBe(false);
    expect(s.currentSlug).toBe('a');
    expect(s.source).toBe(A_EDITED);
  });

  it('"Close doc" lets go of it: back to the library, nothing open, no crash', async () => {
    await useStudio.getState().save();
    useStudio.getState().resolveConflict('theirs');
    const s = useStudio.getState();
    expect(s.currentSlug).toBeNull();
    expect(s.source).toBe(''); // a string, always
    expect(s.savedSource).toBe('');
    expect(s.conflict).toBeNull();
    expect(s.dirty).toBe(false);
    expect(s.mode).toBe('home');
    expect(s.undoStack).toEqual([]);
    expect(() => parseDocument(s.source, 'untitled')).not.toThrow();
  });

  it('the fs event for a clean doc: the failed reload is said, not thrown away', async () => {
    useStudio.setState({ source: A, dirty: false, undoStack: [] });
    useStudio.getState().handleServerEvent({ type: 'fs', slug: 'a' });
    await flush();
    const s = useStudio.getState();
    expect(s.source).toBe(A); // still a string, still on screen
    expect(s.toasts.some((t) => t.message.startsWith('a changed on disk but could not be reloaded'))).toBe(true);
  });

  it('the banner goes when the file comes back', async () => {
    // A clean doc saved with ⌘S after its file was removed…
    useStudio.setState({ source: A, dirty: false, undoStack: [] });
    await useStudio.getState().save();
    expect(useStudio.getState().conflict).toEqual({ deleted: true });
    // …then the file reappears (a branch switched back), same text or new.
    disk.files.set('a', A);
    useStudio.getState().handleServerEvent({ type: 'fs', slug: 'a', hash: 'whatever' });
    await flush();
    expect(useStudio.getState().conflict).toBeNull();

    useStudio.setState({ conflict: { deleted: true } });
    disk.files.set('a', `${A}\nBack, and changed.\n`);
    useStudio.getState().handleServerEvent({ type: 'fs', slug: 'a', hash: 'whatever' });
    await flush();
    const s = useStudio.getState();
    expect(s.conflict).toBeNull();
    expect(s.source).toBe(`${A}\nBack, and changed.\n`);
  });

  it('the fs event for a dirty doc toasts too', async () => {
    useStudio.getState().handleServerEvent({ type: 'fs', slug: 'a' });
    await flush();
    const s = useStudio.getState();
    expect(s.conflict).toBeNull(); // the save will raise it, with the right kind
    expect(s.toasts.some((t) => t.message.startsWith('a changed on disk but could not be reloaded'))).toBe(true);
  });
});

describe('an open draft holds external changes back', () => {
  // segments: 0 = meta, 1 = prose, 2 = callout
  const BLOCK_DOC = DOC + '\n```callout\ntone: note\ntitle: Hi\n```\n';
  const THEIRS = BLOCK_DOC + '\nTheirs.\n';

  beforeEach(() => {
    server = { source: BLOCK_DOC, hash: 'h1' };
    useStudio.setState({ source: BLOCK_DOC, savedSource: BLOCK_DOC, baseHash: 'h1' });
  });

  const foreignChange = async (): Promise<void> => {
    server = { source: THEIRS, hash: 'h2' };
    useStudio.getState().handleServerEvent({ type: 'fs', slug: 'guide', hash: 'h2' });
    await flush();
  };

  it('a paragraph being edited is not refetched from under its editor', async () => {
    useStudio.getState().setProseDirty(true);
    await foreignChange();
    const s = useStudio.getState();
    expect(s.source).toBe(BLOCK_DOC); // the editor's index still means what it meant
    expect(s.baseHash).toBe('h1');
    expect(s.refetchOwed).toBe(true);
  });

  it('cancelling the paragraph edit fetches the change it held back', async () => {
    useStudio.getState().setProseDirty(true);
    await foreignChange();
    useStudio.getState().setProseDirty(false); // Esc: draft discarded, doc still clean
    await flush();
    const s = useStudio.getState();
    expect(s.source).toBe(THEIRS);
    expect(s.baseHash).toBe('h2');
    expect(s.refetchOwed).toBe(false);
  });

  it('committing the paragraph edit meets the change in the conflict flow', async () => {
    useStudio.getState().setProseDirty(true);
    await foreignChange();
    // The editor commits (one applyOp), then closes.
    useStudio.getState().applyOp((src, doc) => replaceProse(src, doc, 1, '\nHello, mine.\n'));
    useStudio.getState().setProseDirty(false);
    await flush();
    let s = useStudio.getState();
    expect(s.source).toContain('Hello, mine.'); // not refetched over
    expect(s.source).not.toContain('Theirs.');
    expect(s.baseHash).toBe('h1'); // stale on purpose
    await useStudio.getState().save(); // autosave is off here: the review opens…
    await useStudio.getState().applyReview(); // …and Apply writes
    s = useStudio.getState();
    expect(s.conflict).toEqual({ currentHash: 'h2', currentSource: THEIRS });
    expect(server.source).toBe(THEIRS); // nothing was written over theirs
  });

  it('cancelling a dirty sheet draft fetches the change it held back', async () => {
    useStudio.getState().openSheet(2);
    useStudio.getState().setSheetDirty(true);
    await foreignChange();
    expect(useStudio.getState().source).toBe(BLOCK_DOC);
    useStudio.getState().closeSheet();
    await flush();
    expect(useStudio.getState().source).toBe(THEIRS);
    expect(useStudio.getState().baseHash).toBe('h2');
  });

  it('with no draft open nothing is owed', async () => {
    await foreignChange();
    expect(useStudio.getState().source).toBe(THEIRS);
    expect(useStudio.getState().refetchOwed).toBe(false);
  });
});

describe('undo history and the disk', () => {
  it('a silent refetch restarts history: undo cannot write the external change away', async () => {
    // One saved edit, so there is something to undo into.
    useStudio.setState({ autosave: true });
    useStudio.getState().applyOp((src) => `${src}\nMine.\n`);
    await useStudio.getState().save();
    expect(useStudio.getState().undoStack).toHaveLength(1);
    // An agent appends a paragraph on disk.
    const theirs = `${server.source}\nAgent paragraph.\n`;
    server = { source: theirs, hash: 'h-agent' };
    useStudio.getState().handleServerEvent({ type: 'fs', slug: 'guide', hash: 'h-agent' });
    await flush();
    expect(useStudio.getState().source).toBe(theirs);
    expect(useStudio.getState().undoStack).toEqual([]);
    expect(useStudio.getState().redoStack).toEqual([]);
    // ⌘Z now has nothing to step into.
    useStudio.getState().undo();
    await useStudio.getState().save();
    expect(useStudio.getState().source).toBe(theirs);
    expect(server.source).toBe(theirs); // the agent's paragraph is still on disk
  });

  it('undo back to the saved text is not an unsaved change; redo is one again', () => {
    useStudio.getState().applyOp((src) => `${src}\nMine.\n`);
    expect(useStudio.getState().dirty).toBe(true);
    useStudio.getState().undo();
    expect(useStudio.getState().source).toBe(DOC);
    expect(useStudio.getState().dirty).toBe(false);
    useStudio.getState().redo();
    expect(useStudio.getState().dirty).toBe(true);
  });

  it('undo that lands on a text other than the saved one stays dirty', () => {
    useStudio.getState().applyOp((src) => `${src}\nOne.\n`);
    useStudio.getState().applyOp((src) => `${src}\nTwo.\n`);
    useStudio.getState().undo();
    expect(useStudio.getState().dirty).toBe(true);
  });
});

describe('the Edit Sheet follows its block', () => {
  // 0 meta · 1 prose · 2 callout A · 3 callout B · 4 callout C
  const block = (title: string): string => `\n\`\`\`callout\ntone: note\ntitle: ${title}\n\`\`\`\n`;
  const THREE = DOC + block('A') + block('B') + block('C');
  const titleAt = (index: number): string => {
    const seg = parseDocument(useStudio.getState().source, 'guide').segments[index];
    return seg !== undefined && seg.kind !== 'markdown' ? seg.raw : '(not a block)';
  };

  beforeEach(() => {
    useStudio.setState({ source: THREE, savedSource: THREE });
    useStudio.getState().openSheet(3); // editing B
    useStudio.getState().setSheetDirty(true);
  });

  it('moving the block being edited takes the sheet — and its draft — along', () => {
    const key = useStudio.getState().sheetKey;
    expect(useStudio.getState().moveBlock(3, 5)).toBe(true);
    const s = useStudio.getState();
    expect(s.sheet).toBe(4);
    expect(titleAt(4)).toContain('title: B');
    expect(s.sheetKey).toBe(key); // same sheet: the component is not remounted
    expect(s.sheetDirty).toBe(true);
  });

  it('removing a block above shifts the sheet with its block', () => {
    useStudio.getState().applyOp((src, doc) => removeSegment(src, doc, 2), null);
    expect(useStudio.getState().sheet).toBe(2);
    expect(titleAt(2)).toContain('title: B');
  });

  it('deleting the block being edited closes the sheet — it never slides onto the next block', () => {
    useStudio.getState().applyOp((src, doc) => removeSegment(src, doc, 3), null);
    const s = useStudio.getState();
    expect(titleAt(3)).toContain('title: C'); // what took its index
    expect(s.sheet).toBeNull();
    expect(s.sheetDirty).toBe(false);
  });

  it('undo that removes the block closes the sheet too', () => {
    // History: the doc before B existed.
    useStudio.setState({ undoStack: [DOC + block('A')] });
    useStudio.getState().undo();
    expect(useStudio.getState().sheet).toBeNull();
  });

  it('opening another block is a new sheet; asking again for the same one is not', () => {
    const key = useStudio.getState().sheetKey;
    useStudio.getState().openSheet(3);
    expect(useStudio.getState().sheetKey).toBe(key);
    useStudio.getState().openSheet(4);
    expect(useStudio.getState().sheetKey).toBe(key + 1);
  });
});

describe('moveBlock — a block between two paragraphs', () => {
  const callout = (title: string): string => `\`\`\`callout\ntone: note\ntitle: ${title}\n\`\`\`\n`;
  const META = '```meta\ntitle: T\n```\n';
  // 0 cover · 1 P1 · 2 Callout · 3 P2 · 4 X
  const WITH_X = `${META}\nPara one.\n\n${callout('Callout')}\nPara two.\n\n${callout('X')}`;
  // 0 cover · 1 P1 · 2 Callout · 3 P2
  const AT_END = `${META}\nPara one.\n\n${callout('Callout')}\nPara two.\n`;
  const outline = (): string[] =>
    parseDocument(useStudio.getState().source, 'guide').segments.map((s) =>
      s.kind === 'markdown' ? 'prose' : s.kind === 'meta' ? 'cover' : s.raw.replace(/^[\s\S]*title: /, ''),
    );

  it('[cover, P1, Callout, P2, X]: one slot down lands above X, selected', () => {
    useStudio.setState({ source: WITH_X });
    expect(useStudio.getState().moveBlock(2, 4)).toBe(true);
    expect(outline()).toEqual(['cover', 'prose', 'Callout', 'X']);
    expect(useStudio.getState().selection).toBe(2);
  });

  it('[cover, P1, Callout, P2]: one slot down moves it to the end, no error', () => {
    useStudio.setState({ source: AT_END });
    expect(useStudio.getState().moveBlock(2, 4)).toBe(true);
    expect(outline()).toEqual(['cover', 'prose', 'Callout']);
    const s = useStudio.getState();
    expect(s.selection).toBe(2);
    expect(s.toasts).toEqual([]);
    expect(s.undoStack).toEqual([AT_END]);
  });

  it('moving it up lands above the first paragraph, selected', () => {
    useStudio.setState({ source: WITH_X });
    expect(useStudio.getState().moveBlock(2, 1)).toBe(true);
    expect(outline()).toEqual(['cover', 'Callout', 'prose', 'X']);
    expect(useStudio.getState().selection).toBe(1);
  });
});

describe('saves do not drop work', () => {
  it('an edit made while a save is on the wire is saved by a follow-up autosave', async () => {
    vi.useFakeTimers();
    try {
      const disk = stubDisk({ a: A });
      useStudio.setState({ autosave: true, currentSlug: null, source: '', baseHash: null });
      await useStudio.getState().openDoc('a');
      const release = disk.holdPuts();
      useStudio.getState().applyOp((src) => `${src}\nFirst.\n`);
      await vi.advanceTimersByTimeAsync(800); // autosave fires; the PUT is held
      expect(useStudio.getState().saving).toBe(true);
      useStudio.getState().applyOp((src) => `${src}\nSecond.\n`);
      await vi.advanceTimersByTimeAsync(800); // its timer fires INTO the save and is dropped
      expect(disk.puts).toEqual([]);
      release();
      await vi.advanceTimersByTimeAsync(0); // the first write lands; "Second." is still unsaved
      expect(disk.puts).toHaveLength(1);
      expect(useStudio.getState().dirty).toBe(true);
      await vi.advanceTimersByTimeAsync(800); // the rescheduled autosave
      expect(disk.files.get('a')).toContain('Second.');
      expect(useStudio.getState().dirty).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('"Keep mine" during a save waits for it instead of being dropped', async () => {
    const disk = stubDisk({ a: A });
    useStudio.setState({ currentSlug: null, source: '', baseHash: null });
    await useStudio.getState().openDoc('a');
    useStudio.getState().applyOp((src) => `${src}\nMine.\n`);
    disk.files.set('a', `${A}\nTheirs.\n`); // the disk moved on
    const release = disk.holdPuts();
    useStudio.setState({ autosave: true });
    const first = useStudio.getState().save(); // on the wire; it will 409
    await flush();
    expect(useStudio.getState().saving).toBe(true);
    // The fs event got there first: the banner is up while the write is out.
    useStudio.setState({ conflict: { currentHash: 'x', currentSource: 'theirs' } });
    useStudio.getState().resolveConflict('mine'); // pressed while `saving`
    release();
    await first;
    await flush();
    await flush();
    expect(disk.puts).toEqual([{ slug: 'a', source: A_EDITED, force: true }]);
    expect(useStudio.getState().conflict).toBeNull();
    expect(useStudio.getState().dirty).toBe(false);
  });
});

describe('resync — the event stream came back', () => {
  it('fetches what changed on disk while the stream was down', async () => {
    server = { source: DOC + '\nWhile you were away.\n', hash: 'h2' };
    useStudio.getState().resync();
    await flush();
    expect(useStudio.getState().source).toBe(server.source);
    expect(useStudio.getState().baseHash).toBe('h2');
  });

  it('leaves unsaved edits alone — their save meets the change', async () => {
    useStudio.setState({ dirty: true, source: DOC + '\nMine.\n' });
    server = { source: DOC + '\nTheirs.\n', hash: 'h2' };
    useStudio.getState().resync();
    await flush();
    expect(useStudio.getState().source).toBe(DOC + '\nMine.\n');
  });
});
