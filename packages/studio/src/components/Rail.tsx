/**
 * The persistent left rail — the app's one navigation surface: brand, doc
 * search, the single "New doc" entry, the "All documents" root view, and the
 * project's docs grouped by folder. Footer: Site ↗ (when a server is behind
 * the docs) and Settings (autosave lives there now, out of the top bar).
 *
 * Narrow windows (≤820px) collapse the rail to a 52px icon strip; the search
 * icon (or ⌘K) opens the full rail as a temporary drawer over the canvas.
 *
 * Wide windows: drag the right edge to resize the rail (double-click resets
 * it; a drag past the left snap hides it), or hide it to the same icon strip
 * with the sidebar button or ⌘\. The size is remembered (`lib/railSize.ts`).
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import markUrl from '../assets/mark.png';
import { hasServer } from '../api/client.js';
import { docCheckStatus } from '../lib/checkView.js';
import { groupDocs } from '../lib/docList.js';
import { useDerived, useStudio } from '../state/store.js';
import {
  dragRail,
  loadRail,
  RAIL_DEFAULT,
  RAIL_MAX,
  RAIL_MIN,
  RAIL_STEP,
  railWidth,
  saveRail,
  type RailSize,
} from '../lib/railSize.js';
import { IconGrid, IconPlus, IconSearch, IconSidebar } from './Icons.js';
import { NewDocDialog } from './NewDocDialog.js';

function SettingsPop({ onClose }: { onClose: () => void }): JSX.Element {
  const autosave = useStudio((s) => s.autosave);
  const setAutosave = useStudio((s) => s.setAutosave);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDown = (e: MouseEvent): void => {
      if (rootRef.current !== null && !rootRef.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [onClose]);

  return (
    <div className="stu-rail-settings" ref={rootRef} role="dialog" aria-label="Settings">
      <div className="stu-rail-settings-title">Settings</div>
      <label className="stu-autosave" data-tour="autosave">
        <input
          type="checkbox"
          checked={autosave}
          onChange={(e) => setAutosave(e.target.checked)}
        />
        <span className="stu-switch" aria-hidden="true" />
        Autosave
      </label>
      <p className="stu-rail-settings-hint">
        Off: ⌘S reviews every change before it touches the disk.
      </p>
    </div>
  );
}

export function Rail(): JSX.Element {
  const docs = useStudio((s) => s.docs);
  const meta = useStudio((s) => s.meta);
  const mode = useStudio((s) => s.mode);
  const currentSlug = useStudio((s) => s.currentSlug);
  const showDoc = useStudio((s) => s.showDoc);
  const setMode = useStudio((s) => s.setMode);
  const { diagnostics } = useDerived();
  const [query, setQuery] = useState('');
  const [newDocOpen, setNewDocOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  /** Narrow-width drawer: the full rail shown over the canvas. */
  const [drawer, setDrawer] = useState(false);
  /** Wide windows: the dragged width, and whether the rail is hidden to its strip. */
  const [size, setSize] = useState<RailSize>(loadRail);
  const [resizing, setResizing] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLElement>(null);

  const docsDir = meta?.docsDir ?? 'docs';
  // Per-doc error dots: the OPEN doc uses the live in-editor diagnostics
  // (they track unsaved edits); every other doc uses the errorCount the
  // doc-list payload carries (absent on older servers → no dot).
  const liveErrors = diagnostics.filter((d) => d.level === 'error').length;

  // The doc-search logic DocSwitcher/HomeView used: title or slug contains.
  const q = query.trim().toLowerCase();
  const groups = useMemo(() => {
    const filtered =
      q === ''
        ? docs
        : docs.filter(
            (d) => d.title.toLowerCase().includes(q) || d.slug.toLowerCase().includes(q),
          );
    return groupDocs(filtered, docsDir);
  }, [docs, q, docsDir]);

  // The layout reads the rail's width from one root variable (the rail, and
  // the keybar that must clear it), and the next visit starts from it.
  useEffect(() => {
    document.documentElement.style.setProperty('--stu-rail-w', `${railWidth(size)}px`);
    saveRail(size);
  }, [size]);

  // ⌘\ hides or shows the rail.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if ((e.metaKey || e.ctrlKey) && e.key === '\\') {
        e.preventDefault();
        setDrawer(false);
        setSize((s) => ({ ...s, collapsed: !s.collapsed }));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const startResize = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (e.button !== 0) return;
    e.preventDefault();
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);
    setResizing(true);
    const left = rootRef.current?.getBoundingClientRect().left ?? 0;
    const onMove = (ev: PointerEvent): void => {
      setSize((s) => dragRail(ev.clientX - left, s));
    };
    const onUp = (ev: PointerEvent): void => {
      handle.releasePointerCapture(ev.pointerId);
      handle.removeEventListener('pointermove', onMove);
      handle.removeEventListener('pointerup', onUp);
      handle.removeEventListener('pointercancel', onUp);
      setResizing(false);
    };
    handle.addEventListener('pointermove', onMove);
    handle.addEventListener('pointerup', onUp);
    handle.addEventListener('pointercancel', onUp);
  };

  const resizeByKey = (e: React.KeyboardEvent<HTMLDivElement>): void => {
    const step = e.shiftKey ? RAIL_STEP * 4 : RAIL_STEP;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      const delta = e.key === 'ArrowLeft' ? -step : step;
      setSize((s) => (s.collapsed ? { ...s, collapsed: delta < 0 } : dragRail(s.width + delta, s)));
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setSize((s) => ({ ...s, collapsed: !s.collapsed }));
    }
  };

  // ⌘K focuses the doc search (and opens the drawer on narrow widths).
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setDrawer(true);
        requestAnimationFrame(() => searchRef.current?.focus());
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // The drawer dismisses like a popover: click outside or Esc.
  useEffect(() => {
    if (!drawer) return;
    const onDown = (e: MouseEvent): void => {
      if (rootRef.current !== null && !rootRef.current.contains(e.target as Node)) {
        setDrawer(false);
      }
    };
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setDrawer(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [drawer]);

  const goHome = (): void => {
    setDrawer(false);
    setMode('home');
  };

  // The store shows the canvas once the doc is open — and stays put when the
  // switch is refused (unsaved edits that could not be saved first).
  const openRow = (slug: string): void => {
    setDrawer(false);
    void showDoc(slug);
  };

  const siteHref =
    mode !== 'home' && currentSlug !== null ? `/site/${currentSlug}.html` : '/site/';

  return (
    <nav
      className={`stu-rail ${drawer ? 'stu-rail-drawer' : ''} ${size.collapsed ? 'stu-rail-collapsed' : ''} ${resizing ? 'stu-rail-resizing' : ''}`}
      aria-label="Documents"
      ref={rootRef}
      data-tour="rail"
    >
      {/* 52px icon strip — the whole rail on narrow windows (CSS-gated). */}
      <div className="stu-rail-mini" aria-hidden={drawer}>
        <button type="button" className="stu-rail-mini-mark" title="All documents" onClick={goHome}>
          <img src={markUrl} alt="" />
        </button>
        <button
          type="button"
          className="stu-rail-mini-btn"
          title="Search docs (⌘K)"
          onClick={() => {
            setDrawer(true);
            requestAnimationFrame(() => searchRef.current?.focus());
          }}
        >
          <IconSearch size={15} />
        </button>
        <button
          type="button"
          className={`stu-rail-mini-btn ${mode === 'home' ? 'stu-rail-mini-on' : ''}`}
          title="All documents"
          onClick={goHome}
        >
          <IconGrid size={15} />
        </button>
        <button
          type="button"
          className="stu-rail-mini-btn"
          title="New doc"
          onClick={() => setNewDocOpen(true)}
        >
          <IconPlus size={15} />
        </button>
        <button
          type="button"
          className="stu-rail-mini-btn stu-rail-show"
          title={'Show sidebar (⌘\\)'}
          aria-label="Show sidebar"
          onClick={() => setSize((s) => ({ ...s, collapsed: false }))}
        >
          <IconSidebar size={15} />
        </button>
      </div>

      <div className="stu-rail-full">
        <div className="stu-rail-top">
          <button type="button" className="stu-rail-brand" title="All documents" onClick={goHome}>
            <img src={markUrl} alt="" className="stu-rail-mark" aria-hidden="true" />
            <span className="stu-rail-name">
              chiltepin <em>studio</em>
            </span>
          </button>
          <button
            type="button"
            className="stu-rail-hide"
            title={'Hide sidebar (⌘\\)'}
            aria-label="Hide sidebar"
            onClick={() => {
              setDrawer(false);
              setSize((s) => ({ ...s, collapsed: true }));
            }}
          >
            <IconSidebar size={14} />
          </button>
        </div>

        <label className={`stu-rail-search ${docs.length === 0 ? 'stu-rail-search-off' : ''}`}>
          <IconSearch size={13} />
          <input
            ref={searchRef}
            type="text"
            placeholder="Search docs"
            aria-label="Search docs"
            disabled={docs.length === 0}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              const first = groups[0]?.docs[0];
              if (e.key === 'Enter' && q !== '' && first !== undefined) openRow(first.slug);
            }}
          />
          <kbd>⌘K</kbd>
        </label>

        <button type="button" className="stu-rail-new" onClick={() => setNewDocOpen(true)}>
          <IconPlus size={12} />
          New doc
        </button>

        <button
          type="button"
          className={`stu-rail-doc stu-rail-root ${mode === 'home' ? 'stu-rail-doc-on' : ''}`}
          onClick={goHome}
        >
          <IconGrid size={14} />
          <span className="stu-rail-doc-name">All documents</span>
        </button>

        <div className="stu-rail-scroll">
          {groups.map((g) => (
            <div key={g.key === '' ? '.' : g.key}>
              <div className="stu-rail-group">
                <span>{g.label}</span>
                <span className="stu-num">{g.docs.length}</span>
              </div>
              {g.docs.map((d) => {
                const on = mode !== 'home' && d.slug === currentSlug;
                return (
                  <button
                    key={d.slug}
                    type="button"
                    className={`stu-rail-doc ${on ? 'stu-rail-doc-on' : ''}`}
                    title={d.slug}
                    onClick={() => openRow(d.slug)}
                  >
                    <span className="stu-rail-doc-name">{d.title}</span>
                    {docCheckStatus(d, { slug: currentSlug, errors: liveErrors }).kind ===
                      'errors' && <span className="stu-rail-dot" aria-label="has errors" />}
                  </button>
                );
              })}
            </div>
          ))}
          {q !== '' && groups.length === 0 && (
            <div className="stu-rail-none">No matching docs</div>
          )}
        </div>

        <div className="stu-rail-foot">
          {hasServer && (
            <a href={siteHref} target="_blank" rel="noreferrer" title="Open the built site in a new tab">
              Site ↗
            </a>
          )}
          <div className="stu-rail-foot-settings">
            <button type="button" onClick={() => setSettingsOpen(!settingsOpen)}>
              Settings
            </button>
            {settingsOpen && <SettingsPop onClose={() => setSettingsOpen(false)} />}
          </div>
        </div>
      </div>

      {/* Drag to resize; double-click resets; arrows step, Enter hides or shows. */}
      <div
        className="stu-rail-resize"
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize sidebar"
        aria-valuemin={RAIL_MIN}
        aria-valuemax={RAIL_MAX}
        aria-valuenow={railWidth(size)}
        tabIndex={0}
        title="Drag to resize · double-click to reset"
        onPointerDown={startResize}
        onDoubleClick={() => setSize({ width: RAIL_DEFAULT, collapsed: false })}
        onKeyDown={resizeByKey}
      />

      {newDocOpen && <NewDocDialog onClose={() => setNewDocOpen(false)} />}
    </nav>
  );
}
