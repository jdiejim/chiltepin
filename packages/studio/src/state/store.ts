/**
 * The studio's single zustand store.
 *
 * The source string is the canonical client-side state — every mutation goes
 * through {@link StudioState.applyOp}, which runs a pure edit op from
 * `chiltepin-core` against the CURRENT source + its parsed document, pushes an
 * undo snapshot, and schedules autosave. Derived views (parsed doc,
 * diagnostics, rendered HTML) live in `derive.ts`, memoised outside React.
 *
 * Sync rules for SSE events are pure functions in `sync.ts`; this module only
 * wires their decisions to fetches and state.
 */

import { create } from 'zustand';
import {
  moveSegment,
  parseDocument,
  replaceBlockBody,
  type Document,
} from 'chiltepin-core';
import {
  fetchDoc,
  fetchDocs,
  fetchMeta,
  saveDoc,
  type DocListItem,
  type StudioMeta,
} from '../api/client.js';
import { importDoc } from '../api/client.js';
import { readShareUrl } from '../lib/shareLink.js';
import type { ServerEvent } from '../api/events.js';
import { firstContentIndex, newDocSource } from '../lib/newDoc.js';
import { derive } from './derive.js';
import {
  canMoveSegment,
  decideFsEvent,
  followSegment,
  isDeletedOnDisk,
  movedIndex,
  versionChanged,
  type DocConflict,
} from './sync.js';

/** An edit operation: pure `(source, doc) → newSource`. May throw Range/TypeError. */
type EditOp = (source: string, doc: Document) => string;

/** A transient toast message. */
interface Toast {
  readonly id: number;
  readonly message: string;
  readonly tone: 'error' | 'info';
}

const UNDO_CAP = 100;
const AUTOSAVE_MS = 800;

/** The studio's three surfaces: editing canvas, built-site preview, deck. */
type StudioMode = 'home' | 'edit' | 'present';

/** The insert picker while open: which face, where it inserts, where it sits. */
export interface PickerOpenState {
  /** Compact popover (gap '+' / slash) or the expanded browse gallery. */
  readonly view: 'compact' | 'browse';
  /** Gap index the insert lands at; `null` = after selection, else doc end. */
  readonly index: number | null;
  /** Viewport point the compact popover anchors to; `null` = centered. */
  readonly anchor: { readonly x: number; readonly y: number } | null;
}

interface StudioState {
  meta: StudioMeta | null;
  docs: readonly DocListItem[];
  currentSlug: string | null;
  source: string;
  /**
   * The last SAVED source — the review dialog's diff baseline. Tracks
   * `baseHash`: set on openDoc/newDoc, save success, silent refetch, and
   * adopting "theirs" in a conflict.
   */
  savedSource: string;
  baseHash: string | null;
  dirty: boolean;
  saving: boolean;
  savedAt: number | null;
  autosave: boolean;
  /**
   * Review-before-write: non-null while the review dialog is open. `'save'`
   * came from an explicit save with autosave OFF; `'enable-autosave'` from
   * flipping autosave back ON while dirty (the toggle only commits on Apply).
   */
  review: 'save' | 'enable-autosave' | null;
  /**
   * The doc a switch is waiting to open (or the name of one about to be
   * created) while the review dialog is up: leaving a doc with unsaved edits
   * and autosave OFF goes through the review first. Apply saves, then opens
   * it; Cancel stays. `null` for a plain save. Read only while `review` is set.
   */
  reviewThen: string | null;
  /**
   * A pending destructive delete awaiting its anchored confirm popover.
   * `run` performs the deletion (an applyOp closure owned by the trigger
   * site); `anchor` is a viewport point the popover attaches to.
   */
  pendingDelete: {
    readonly label: string;
    readonly anchor: { readonly x: number; readonly y: number };
    readonly run: () => void;
  } | null;
  /**
   * A pending OpenAPI import awaiting its confirm dialog (slug input).
   * `create` builds + opens the doc for the confirmed slug; owned by the
   * import flow in `lib/importActions.ts`.
   */
  pendingImport: {
    readonly title: string;
    readonly defaultSlug: string;
    readonly create: (slug: string) => void;
  } | null;
  /**
   * Which surface fills the area under the top bar: the Home doc grid, the
   * editing canvas, or the current doc as a slide deck (Present). The built
   * site opens in its own browser tab (`/site/…`) — it is a website, not a
   * mode. Edit state (source, selection, undo) survives mode switches.
   */
  mode: StudioMode;
  selection: number | null;
  /**
   * Part selection — one `data-bp` part of the selected block (a level
   * between block selection and the micro-editor). Cleared whenever the block
   * selection changes, a doc opens, the sheet opens, or history moves.
   */
  partSel: { readonly seg: number; readonly path: string } | null;
  /**
   * PEN MODE on the selected diagram block: which segment offers it and
   * whether it is armed. The DirectLayer owns the behaviour and publishes
   * the state here so the block toolbar (in Canvas) can render the toggle.
   */
  penMode: { readonly seg: number; readonly on: boolean } | null;
  /**
   * What stands between the editor's text and the disk: the file changed
   * under unsaved edits, or it is gone (deleted, moved, renamed). Autosave
   * pauses until {@link resolveConflict}.
   */
  conflict: DocConflict | null;
  undoStack: readonly string[];
  redoStack: readonly string[];
  toasts: readonly Toast[];
  /** Segment index open in the Edit Sheet, or `null`. */
  sheet: number | null;
  /** True once the sheet's draft diverged from the block's raw. */
  sheetDirty: boolean;
  /**
   * Bumped each time the sheet opens on a block. The sheet component keys on
   * it instead of the segment index, so a draft survives its block moving
   * (the index changes, the block does not) and never leaks into another.
   */
  sheetKey: number;
  /**
   * True while an in-place paragraph editor holds text that differs from its
   * paragraph. Like a dirty sheet draft, it holds external changes back: the
   * editor addresses its paragraph by index, and a refetch would move the
   * document under it.
   */
  proseDirty: boolean;
  /**
   * True when an external change to the open doc was held back by an open
   * draft (sheet or paragraph). Cancelling the draft fetches it; committing
   * the draft leaves it to the save, which meets it in the conflict flow.
   */
  refetchOwed: boolean;
  /** True while the sheet edits a JUST-INSERTED block (keyboard-first mode). */
  sheetFresh: boolean;
  /**
   * Top-level YAML field the sheet should reveal (expand/scroll/flash/focus)
   * when it opens — set by the check popover's "Open field →", consumed (and
   * cleared) by the sheet on mount.
   */
  sheetReveal: string | null;
  /** Segment index for the "press / for the next block" affordance, or null. */
  slashHintAt: number | null;
  /**
   * The unified insert picker's open state, or `null` while closed. Browse
   * view is an OVERLAY, not a mode — it can open over Edit/Present alike;
   * only inserting from it requires (and switches back to) Edit.
   */
  picker: PickerOpenState | null;
  /** Live drag payload (HTML5 dataTransfer is unreadable during dragover). */
  dragging: { kind: 'move'; from: number } | null;
  loaded: boolean;
  /** The studio server version this tab was loaded against. */
  initialVersion: string | null;
  /** True once the server reports a NEWER version — this tab is stale. */
  updateAvailable: boolean;

  init: () => Promise<void>;
  refreshDocs: () => Promise<void>;
  /**
   * Opens `slug`. Unsaved edits in the doc being left are never dropped:
   * with autosave ON they are saved first (the switch is refused, with a
   * toast, when that save fails or conflicts); with autosave OFF the review
   * dialog opens and the switch waits for Apply. Asking for the doc that is
   * already open with unsaved edits fetches nothing — the editor's text is
   * the newest there is.
   */
  openDoc: (slug: string) => Promise<void>;
  /**
   * A doc the author picked (rail row, library card, check row): opens it
   * and shows the canvas. Stays where it is when the switch was refused.
   */
  showDoc: (slug: string) => Promise<void>;
  /**
   * Creates a doc via the PUT path and opens it in the Edit Sheet: the cover
   * of a blank doc, or the first content block when `source` carries one (an
   * import). Resolves `true` when the doc was created; `false` when it was
   * not (the name is taken, the write failed, or the open doc's unsaved
   * edits could not be saved first) — a toast or the review dialog has said
   * why, and the caller keeps its dialog open.
   */
  newDoc: (slug: string, source?: string) => Promise<boolean>;
  applyOp: (op: EditOp, select?: number | null) => boolean;
  /**
   * Moves segment `from` to gap `to`, guarded: the meta cover never moves and
   * nothing moves above it ({@link canMoveSegment}). Silently no-ops on a
   * disallowed move. The moved block stays selected where it lands.
   */
  moveBlock: (from: number, to: number) => boolean;
  /** Refetches `/api/meta` and flags `updateAvailable` on a version change. */
  checkVersion: () => Promise<void>;
  /**
   * Switches the mode. Transient edit chrome closes through its cancel paths
   * (the sheet is a draft, review/delete just dismiss) — no data loss, and no
   * modal can linger over a non-edit surface.
   */
  setMode: (mode: StudioMode) => void;
  select: (i: number | null) => void;
  setPartSel: (sel: StudioState['partSel']) => void;
  setPenMode: (pen: StudioState['penMode']) => void;
  /**
   * Saves the doc. With autosave ON (or `force`) this writes immediately —
   * today's behaviour. With autosave OFF and a dirty doc it opens the review
   * dialog instead; nothing hits the disk until {@link applyReview}.
   */
  save: (force?: boolean) => Promise<void>;
  /** Review dialog "Apply": writes via the normal save path (409s intact). */
  applyReview: () => Promise<void>;
  /** Review dialog "Cancel": stays dirty, nothing written. */
  cancelReview: () => void;
  /** Arms the delete-confirm popover for a destructive delete. */
  requestDelete: (req: NonNullable<StudioState['pendingDelete']>) => void;
  /** Confirms the pending delete: runs its op and closes the popover. */
  confirmDelete: () => void;
  /** Dismisses the pending delete without touching the doc. */
  cancelDelete: () => void;
  /** Arms the OpenAPI-import confirm dialog. */
  requestImport: (req: NonNullable<StudioState['pendingImport']>) => void;
  /** Confirms the pending import: creates the doc under `slug` and closes. */
  confirmImport: (slug: string) => void;
  /** Dismisses the pending import without creating anything. */
  cancelImport: () => void;
  undo: () => void;
  redo: () => void;
  resolveConflict: (choice: 'theirs' | 'mine') => void;
  setAutosave: (on: boolean) => void;
  /**
   * Opens the sheet; `fresh` marks a just-inserted block (arrays pre-open);
   * `revealField` asks the sheet to reveal that top-level YAML field.
   */
  openSheet: (index: number, fresh?: boolean, revealField?: string) => void;
  /** Closes without committing; `showSlashHint` keeps the "/ next" affordance. */
  closeSheet: (showSlashHint?: boolean) => void;
  setSheetDirty: (dirty: boolean) => void;
  /** Published by the in-place paragraph editor while its draft differs. */
  setProseDirty: (dirty: boolean) => void;
  dismissSlashHint: () => void;
  /**
   * Opens the insert picker. Transient edit chrome closes through its cancel
   * paths first (sheet draft discarded, review/delete/import dismissed) —
   * the picker never stacks over another dialog. `index` pins the gap the
   * insert lands at (a gap '+' passes its index); `null` means "after the
   * selection, else at the doc end", resolved at pick time. `anchor` places
   * the compact popover at a viewport point; `null` centers it.
   */
  openPicker: (opts?: {
    readonly view?: 'compact' | 'browse';
    readonly index?: number | null;
    readonly anchor?: { readonly x: number; readonly y: number } | null;
  }) => void;
  closePicker: () => void;
  /** Compact → browse in place ("Browse all blocks"); keeps the pinned index. */
  expandPicker: () => void;
  /** The top bar's Library entry: the picker, straight into browse view. */
  openLibrary: () => void;
  /**
   * Commits an Edit-Sheet draft: ONE applyOp (one undo step, one autosave)
   * replacing the sheet block's YAML body, then closes the sheet.
   */
  commitSheet: (raw: string) => boolean;
  setDragging: (d: StudioState['dragging']) => void;
  handleServerEvent: (ev: ServerEvent) => void;
  /**
   * The event stream came back after a drop (server restart, sleep): any doc
   * may have changed unseen, so treat it as one unattributed change.
   */
  resync: () => void;
  toast: (message: string, tone?: Toast['tone']) => void;
  dismissToast: (id: number) => void;
}

/** How one write ended. `idle`: nothing was written (no doc, or one already on the wire). */
type SaveOutcome = 'saved' | 'conflict' | 'failed' | 'idle';

let toastSeq = 0;
let autosaveTimer: ReturnType<typeof setTimeout> | null = null;
/** The save on the wire, so a doc switch or a forced save can wait for it. */
let saveInFlight: Promise<SaveOutcome> | null = null;
/** Bumped by every open / create / close: the last one asked for wins. */
let openTicket = 0;
/** Settles the doc switch that is waiting on the review dialog. */
let reviewWaiter: ((applied: boolean) => void) | null = null;

/** A draft that addresses the document by index is open and has changes. */
function draftOpen(s: Pick<StudioState, 'sheet' | 'sheetDirty' | 'proseDirty'>): boolean {
  return (s.sheet !== null && s.sheetDirty) || s.proseDirty;
}

export const useStudio = create<StudioState>()((set, get, api) => {
  const settleReview = (applied: boolean): void => {
    const waiter = reviewWaiter;
    reviewWaiter = null;
    waiter?.(applied);
  };

  // Whatever closes the review dialog without applying it (Cancel, a mode
  // switch, the picker) also ends the doc switch that was waiting on it.
  api.subscribe((state, prev) => {
    if (prev.review !== null && state.review === null) settleReview(false);
  });

  const cancelAutosave = (): void => {
    if (autosaveTimer !== null) clearTimeout(autosaveTimer);
    autosaveTimer = null;
  };

  const scheduleAutosave = (): void => {
    if (autosaveTimer !== null) clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(() => {
      autosaveTimer = null;
      const s = get();
      if (s.autosave && s.dirty && s.conflict === null && !s.saving) void s.save();
    }, AUTOSAVE_MS);
  };

  /**
   * Keeps the open Edit Sheet on ITS block when the source changes to `next`.
   * The sheet addresses its block by index, and any edit above it shifts
   * that index: follow the block by content, and close the sheet when the
   * block is gone — never let it slide onto whatever took its place.
   *
   * `inPlace` is for content that arrives from disk: a block rewritten where
   * it stands is still the sheet's block (the sheet reloads it).
   */
  const sheetAfter = (s: StudioState, next: string, inPlace = false): Partial<StudioState> => {
    if (s.sheet === null || s.currentSlug === null) return {};
    const before = derive(s.source, s.currentSlug).doc.segments;
    const after = parseDocument(next, s.currentSlug).segments;
    let index = followSegment(before, after, s.sheet);
    if (index === null && inPlace) {
      const was = before[s.sheet];
      const now = after[s.sheet];
      if (was !== undefined && now !== undefined && was.kind !== 'markdown' && now.kind === was.kind) {
        index = s.sheet;
      }
    }
    if (index === s.sheet) return {};
    if (index !== null) return { sheet: index };
    return { sheet: null, sheetDirty: false, sheetFresh: false, sheetReveal: null };
  };

  const setSourceEdited = (next: string, select?: number | null): void => {
    const s = get();
    set({
      undoStack: [...s.undoStack.slice(-(UNDO_CAP - 1)), s.source],
      redoStack: [],
      source: next,
      dirty: true,
      ...(select !== undefined ? { selection: select } : {}),
      ...sheetAfter(s, next),
    });
    scheduleAutosave();
  };

  /** The actual write — `save()` routes here directly or via the review. */
  const doSave = (force = false): Promise<SaveOutcome> => {
    const s = get();
    if (s.currentSlug === null || s.saving) return Promise.resolve('idle');
    const slug = s.currentSlug;
    const snapshot = s.source;
    set({ saving: true });
    const write = async (): Promise<SaveOutcome> => {
      try {
        const result = await saveDoc(slug, snapshot, s.baseHash ?? undefined, force);
        if (get().currentSlug !== slug) return 'idle'; // user switched docs mid-flight
        if (result.ok) {
          set({
            baseHash: result.hash,
            savedSource: snapshot,
            savedAt: Date.now(),
            dirty: get().source !== snapshot,
            conflict: null,
          });
          void get().refreshDocs();
          // An edit made while this write was on the wire had its own timer
          // fire into `saving` and be dropped: give it another.
          if (get().dirty) scheduleAutosave();
          return 'saved';
        }
        // A 409 with nothing to compare against: the file left the disk.
        set({ conflict: 'missing' in result ? { deleted: true } : result.conflict });
        return 'conflict';
      } catch (err) {
        get().toast(`Save failed: ${(err as Error).message}`, 'error');
        return 'failed';
      } finally {
        set({ saving: false });
      }
    };
    const run = write();
    saveInFlight = run;
    void run.finally(() => {
      if (saveInFlight === run) saveInFlight = null;
    });
    return run;
  };

  /** Says why the open doc cannot be left while its conflict is unresolved. */
  const toastConflictBlocks = (slug: string, conflict: DocConflict): void => {
    get().toast(
      isDeletedOnDisk(conflict)
        ? `${slug} is gone from disk. Recreate it or close it in the banner first.`
        : `${slug} changed on disk. Pick a version in the banner first.`,
      'error',
    );
  };

  /**
   * Makes the open doc safe to leave for `then`. Resolves `true` when no
   * unsaved edit is left behind, `false` when the caller must stay — the
   * review dialog, the conflict banner, or a toast has said why.
   */
  const leaveOpenDoc = async (then: string): Promise<boolean> => {
    if (saveInFlight !== null) await saveInFlight; // a write already on the wire
    const s = get();
    if (s.currentSlug === null || !s.dirty) return true;
    const slug = s.currentSlug;
    if (s.conflict !== null) {
      toastConflictBlocks(slug, s.conflict);
      return false;
    }
    if (!s.autosave) {
      // Review-before-write holds for a doc switch too: show what would be
      // written, and let Apply (save, then go) or Cancel (stay) decide.
      settleReview(false);
      return new Promise<boolean>((resolve) => {
        reviewWaiter = resolve;
        set({ review: 'save', reviewThen: then });
      });
    }
    cancelAutosave();
    let outcome = await doSave();
    if (outcome === 'saved' && get().dirty) outcome = await doSave(); // an edit landed mid-save
    const after = get();
    if (outcome === 'conflict' && after.conflict !== null) toastConflictBlocks(slug, after.conflict);
    // A failed write has toasted "Save failed: …" already.
    return outcome === 'saved' && !after.dirty;
  };

  /** Lets go of the open doc: back to the library with nothing open. */
  const closeDoc = (): void => {
    cancelAutosave();
    openTicket += 1;
    set({
      currentSlug: null,
      refetchOwed: false,
      source: '',
      savedSource: '',
      baseHash: null,
      dirty: false,
      savedAt: null,
      mode: 'home',
      selection: null,
      partSel: null,
      sheet: null,
      sheetDirty: false,
      sheetFresh: false,
      sheetReveal: null,
      slashHintAt: null,
      conflict: null,
      review: null,
      pendingDelete: null,
      pendingImport: null,
      undoStack: [],
      redoStack: [],
    });
    void get().refreshDocs();
  };

  /** Tells the author a change on disk never made it to the canvas. */
  const toastReloadFailed = (slug: string, err: unknown): void => {
    if (get().currentSlug !== slug) return;
    const why = err instanceof Error ? err.message : String(err);
    get().toast(`${slug} changed on disk but could not be reloaded: ${why}`, 'error');
  };

  /**
   * Repaints the open doc from disk — unless local edits, an open draft, or
   * another doc got there first.
   */
  const refetchOpenDoc = (slug: string): void => {
    void fetchDoc(slug)
      .then((payload) => {
        const cur = get();
        if (cur.currentSlug !== slug) return;
        if (cur.dirty) return; // an edit landed while fetching — don't clobber
        if (draftOpen(cur)) {
          set({ refetchOwed: true }); // a draft opened while fetching — hold it back
          return;
        }
        // The file answers again: a "gone from disk" banner no longer holds.
        const back = isDeletedOnDisk(cur.conflict) ? { conflict: null } : {};
        if (payload.hash === cur.baseHash) {
          if (isDeletedOnDisk(cur.conflict)) set({ conflict: null });
          return;
        }
        const keep = cur.selection;
        const segCount = parseDocument(payload.source, slug).segments.length;
        set({
          ...back,
          source: payload.source,
          savedSource: payload.source,
          baseHash: payload.hash,
          dirty: false,
          selection: keep !== null && keep < segCount ? keep : null,
          // The undo snapshots predate what is on disk now. Undoing into one
          // would write the external change away with a fresh base hash and
          // no conflict — history restarts from the disk's version.
          undoStack: [],
          redoStack: [],
          ...sheetAfter(cur, payload.source, true),
        });
      })
      .catch((err: unknown) => toastReloadFailed(slug, err));
  };

  /**
   * A draft just closed. If it held an external change back, fetch that
   * change now — unless the draft was committed: the doc is dirty on a stale
   * base then, and its save meets the change in the conflict flow.
   */
  const releaseDraft = (): void => {
    const s = get();
    if (!s.refetchOwed || draftOpen(s)) return;
    set({ refetchOwed: false });
    if (s.dirty || s.currentSlug === null) return;
    refetchOpenDoc(s.currentSlug);
  };

  return {
    meta: null,
    docs: [],
    currentSlug: null,
    source: '',
    savedSource: '',
    baseHash: null,
    dirty: false,
    saving: false,
    savedAt: null,
    autosave: true,
    review: null,
    reviewThen: null,
    pendingDelete: null,
    pendingImport: null,
    mode: 'home',
    selection: null,
    partSel: null,
    penMode: null,
    conflict: null,
    undoStack: [],
    redoStack: [],
    toasts: [],
    sheet: null,
    sheetDirty: false,
    sheetKey: 0,
    proseDirty: false,
    refetchOwed: false,
    sheetFresh: false,
    sheetReveal: null,
    slashHintAt: null,
    picker: null,
    dragging: null,
    loaded: false,
    initialVersion: null,
    updateAvailable: false,

    init: async () => {
      try {
        // A share link brings its own document: import it before listing, so
        // the studio opens on what the link was sent for.
        let shared: string | null = null;
        let sharedMode: StudioMode | null = null;
        try {
          const link = await readShareUrl(window.location.href);
          if (link !== null) {
            shared = await importDoc(link.source, link.title ?? 'shared');
            // Drop the payload from the address bar — it has been stored, and
            // a multi-kilobyte URL left in history helps nobody.
            window.history.replaceState(null, '', window.location.pathname);
            // A link was sent for a document, so land on it rather than on the
            // library — `?present=1` opens straight into the deck. The mode is
            // applied after the document opens; present mode with nothing open
            // is an empty deck.
            sharedMode = link.present ? 'present' : 'edit';
          }
        } catch (err) {
          get().toast(`That link could not be opened: ${(err as Error).message}`, 'error');
        }

        const [meta, docs] = await Promise.all([fetchMeta(), fetchDocs()]);
        set({ meta, docs, loaded: true, initialVersion: meta.version });
        const first = docs[0];
        const open = shared ?? (get().currentSlug === null ? first?.slug : undefined);
        if (open !== undefined) await get().openDoc(open);
        if (sharedMode !== null) set({ mode: sharedMode });
      } catch (err) {
        set({ loaded: true });
        get().toast(`Could not reach the studio server: ${(err as Error).message}`, 'error');
      }
    },

    refreshDocs: async () => {
      try {
        set({ docs: await fetchDocs() });
      } catch {
        /* transient — the SSE stream will trigger another refresh */
      }
    },

    openDoc: async (slug) => {
      const s = get();
      // Already open, with unsaved edits: the editor's text is the newest
      // there is. Fetching would replace it with the disk's older copy.
      if (slug === s.currentSlug && s.dirty) return;
      const ticket = ++openTicket;
      if (!(await leaveOpenDoc(slug))) return;
      if (ticket !== openTicket) return; // another open was asked for meanwhile
      try {
        const payload = await fetchDoc(slug);
        if (ticket !== openTicket) return; // …or its answer came in first
        set({
          currentSlug: slug,
          refetchOwed: false,
          source: payload.source,
          savedSource: payload.source,
          baseHash: payload.hash,
          dirty: false,
          selection: null,
          partSel: null,
          sheet: null,
          sheetDirty: false,
          conflict: null,
          review: null,
          pendingDelete: null,
          pendingImport: null,
          undoStack: [],
          redoStack: [],
        });
      } catch (err) {
        get().toast(`Could not open ${slug}: ${(err as Error).message}`, 'error');
      }
    },

    showDoc: async (slug) => {
      await get().openDoc(slug);
      const s = get();
      if (s.currentSlug === slug && s.mode !== 'edit') s.setMode('edit');
    },

    newDoc: async (slug, givenSource) => {
      // Creating a doc leaves the open one: its unsaved edits go first.
      if (!(await leaveOpenDoc(slug))) return false;
      try {
        const source = givenSource ?? newDocSource(slug);
        const result = await saveDoc(slug, source); // no baseHash → create
        if (!result.ok) {
          get().toast(`A doc named "${slug}" already exists.`, 'error');
          return false;
        }
        await get().refreshDocs();
        openTicket += 1; // an open still on the wire must not land over this doc
        set({
          currentSlug: slug,
          refetchOwed: false,
          source,
          savedSource: source,
          baseHash: result.hash,
          // A created doc opens on the canvas. From the library ("All
          // documents") the cover editor used to open over the card grid,
          // and "Done" left the author back in the library.
          mode: 'edit',
          dirty: false,
          selection: null,
          partSel: null,
          sheet: null,
          sheetDirty: false,
          conflict: null,
          review: null,
          pendingDelete: null,
          pendingImport: null,
          undoStack: [],
          redoStack: [],
          savedAt: Date.now(),
        });
        // Fast path: land straight in "fill it out" mode — the cover editor
        // for a blank doc (Title focused; ⌘⏎ drops back on the canvas ready
        // for `/`), or the FIRST content block of an imported doc so
        // Tab/Enter walks the author through every section.
        get().openSheet(firstContentIndex(source, slug), true);
        return true;
      } catch (err) {
        get().toast(`Could not create ${slug}: ${(err as Error).message}`, 'error');
        return false;
      }
    },

    applyOp: (op, select) => {
      const s = get();
      if (s.currentSlug === null) return false;
      try {
        const { doc } = derive(s.source, s.currentSlug);
        const next = op(s.source, doc);
        setSourceEdited(next, select);
        return true;
      } catch (err) {
        get().toast(`Edit failed: ${(err as Error).message}`, 'error');
        return false;
      }
    },

    moveBlock: (from, to) => {
      const s = get();
      if (s.currentSlug === null) return false;
      const { doc } = derive(s.source, s.currentSlug);
      if (!canMoveSegment(doc.segments.map((seg) => seg.kind), from, to)) return false;
      let next: string;
      let landed: number;
      try {
        next = moveSegment(s.source, doc, from, to);
        // Where it landed is read off the moved document: prose runs merge
        // around a moved block, so `to` / `to - 1` can point one slot away.
        landed = movedIndex(doc.segments, parseDocument(next, s.currentSlug).segments, from, to);
      } catch (err) {
        s.toast(`Edit failed: ${(err as Error).message}`, 'error');
        return false;
      }
      return s.applyOp(() => next, landed);
    },

    checkVersion: async () => {
      const baseline = get().initialVersion;
      if (baseline === null || get().updateAvailable) return;
      try {
        const meta = await fetchMeta();
        if (versionChanged(baseline, meta.version)) set({ updateAvailable: true });
      } catch {
        /* server unreachable — the SSE layer surfaces that separately */
      }
    },

    setMode: (mode) => {
      const s = get();
      if (mode === s.mode) return;
      set({
        mode,
        // Close transient chrome via its cancel semantics: the sheet draft is
        // discarded (same as Esc), the review stays-dirty-nothing-written,
        // the delete popover dismisses. Part selection belongs to the canvas.
        ...(s.sheet !== null ? { sheet: null, sheetDirty: false, sheetFresh: false } : {}),
        ...(s.review !== null ? { review: null } : {}),
        ...(s.pendingDelete !== null ? { pendingDelete: null } : {}),
        ...(s.pendingImport !== null ? { pendingImport: null } : {}),
        ...(mode !== 'edit' ? { partSel: null } : {}),
      });
      releaseDraft();
    },

    select: (i) =>
      set({
        selection: i,
        // A DIFFERENT block (or deselect) drops the part selection; re-clicks
        // inside the same block keep it (the click may be what set it).
        ...(i !== get().selection ? { partSel: null } : {}),
        ...(i !== get().slashHintAt ? { slashHintAt: null } : {}),
      }),

    setPartSel: (sel) => set({ partSel: sel }),

    setPenMode: (pen) => set({ penMode: pen }),

    save: async (force = false) => {
      // A forced save is the author's answer to a conflict ("keep mine",
      // "recreate file"): it waits for a write already on the wire instead of
      // being dropped behind it.
      if (force && saveInFlight !== null) await saveInFlight;
      const s = get();
      if (s.currentSlug === null || s.saving) return;
      // Review-before-write: with autosave OFF, a dirty save shows what would
      // change instead of writing. Forced saves (conflict "keep mine") and
      // clean saves keep today's instant path.
      if (!force && !s.autosave && s.dirty) {
        set({ review: 'save', reviewThen: null });
        return;
      }
      await doSave(force);
    },

    applyReview: async () => {
      const intent = get().review;
      if (intent === null) return;
      // Taken before the dialog closes: closing it without this would read as
      // a Cancel to the doc switch that is waiting.
      const waiter = reviewWaiter;
      reviewWaiter = null;
      const slug = get().currentSlug;
      set({ review: null });
      const outcome = await doSave();
      // The autosave toggle only commits once its pending write is applied.
      if (intent === 'enable-autosave') set({ autosave: true });
      if (waiter === null) return;
      const after = get();
      if (outcome === 'conflict' && slug !== null && after.conflict !== null) {
        toastConflictBlocks(slug, after.conflict);
      }
      waiter(outcome === 'saved' && !after.dirty);
    },

    cancelReview: () => set({ review: null }),

    requestDelete: (req) => set({ pendingDelete: req }),

    confirmDelete: () => {
      const p = get().pendingDelete;
      if (p === null) return;
      set({ pendingDelete: null });
      p.run();
    },

    cancelDelete: () => set({ pendingDelete: null }),

    requestImport: (req) => set({ pendingImport: req }),

    confirmImport: (slug) => {
      const p = get().pendingImport;
      if (p === null) return;
      set({ pendingImport: null });
      p.create(slug);
    },

    cancelImport: () => set({ pendingImport: null }),

    undo: () => {
      const s = get();
      const prev = s.undoStack[s.undoStack.length - 1];
      if (prev === undefined) return;
      set({
        undoStack: s.undoStack.slice(0, -1),
        redoStack: [...s.redoStack, s.source],
        source: prev,
        // Back at the saved text there is nothing to write.
        dirty: prev !== s.savedSource,
        selection: null,
        partSel: null,
        ...sheetAfter(s, prev),
      });
      scheduleAutosave();
    },

    redo: () => {
      const s = get();
      const next = s.redoStack[s.redoStack.length - 1];
      if (next === undefined) return;
      set({
        redoStack: s.redoStack.slice(0, -1),
        undoStack: [...s.undoStack.slice(-(UNDO_CAP - 1)), s.source],
        source: next,
        dirty: next !== s.savedSource,
        selection: null,
        partSel: null,
        ...sheetAfter(s, next),
      });
      scheduleAutosave();
    },

    resolveConflict: (choice) => {
      const s = get();
      const conflict = s.conflict;
      if (conflict === null) return;
      if (choice === 'mine') {
        // The editor's text wins: over the disk's version, or back onto a
        // disk that no longer has the file (a forced save recreates it).
        set({ conflict: null });
        void get().save(true);
        return;
      }
      if (isDeletedOnDisk(conflict)) {
        // The disk wins, and the disk has no such file: nothing to reload.
        closeDoc();
        return;
      }
      set({
        undoStack: [...s.undoStack.slice(-(UNDO_CAP - 1)), s.source],
        redoStack: [],
        source: conflict.currentSource,
        savedSource: conflict.currentSource,
        baseHash: conflict.currentHash,
        dirty: false,
        conflict: null,
        selection: null,
        partSel: null,
        ...sheetAfter(s, conflict.currentSource, true),
      });
    },

    setAutosave: (on) => {
      // Flipping autosave back ON while dirty would immediately (and
      // silently) write the pending edits — route that through the review
      // too. The toggle itself only commits when the user applies.
      if (on && get().dirty && get().conflict === null) {
        set({ review: 'enable-autosave', reviewThen: null });
        return;
      }
      set({ autosave: on });
      if (on) scheduleAutosave();
    },
    setDragging: (d) => set({ dragging: d }),

    openSheet: (index, fresh = false, revealField) => {
      const s = get();
      set({
        sheet: index,
        sheetDirty: false,
        // A different block (or a fresh open) is a new sheet; asking again
        // for the block already open keeps the sheet — and its draft.
        sheetKey: index === s.sheet ? s.sheetKey : s.sheetKey + 1,
        sheetFresh: fresh,
        sheetReveal: revealField ?? null,
        selection: index,
        partSel: null,
        slashHintAt: null,
      });
      releaseDraft();
    },
    closeSheet: (showSlashHint = false) => {
      const index = get().sheet;
      set({
        sheet: null,
        sheetDirty: false,
        sheetFresh: false,
        sheetReveal: null,
        slashHintAt: showSlashHint && index !== null ? index : null,
      });
      releaseDraft();
    },
    setSheetDirty: (dirty) => {
      set({ sheetDirty: dirty });
      if (!dirty) releaseDraft();
    },
    setProseDirty: (dirty) => {
      if (get().proseDirty !== dirty) set({ proseDirty: dirty });
      if (!dirty) releaseDraft();
    },
    dismissSlashHint: () => set({ slashHintAt: null }),

    openPicker: (opts = {}) => {
      const s = get();
      set({
        picker: {
          view: opts.view ?? 'compact',
          index: opts.index ?? null,
          anchor: opts.anchor ?? null,
        },
        // Same cancel semantics as setMode: the sheet draft is discarded, the
        // review stays-dirty-nothing-written, delete/import just dismiss.
        ...(s.sheet !== null ? { sheet: null, sheetDirty: false, sheetFresh: false } : {}),
        ...(s.review !== null ? { review: null } : {}),
        ...(s.pendingDelete !== null ? { pendingDelete: null } : {}),
        ...(s.pendingImport !== null ? { pendingImport: null } : {}),
      });
      releaseDraft();
    },
    closePicker: () => set({ picker: null }),
    expandPicker: () => {
      const p = get().picker;
      if (p !== null && p.view === 'compact') set({ picker: { ...p, view: 'browse', anchor: null } });
    },
    openLibrary: () => get().openPicker({ view: 'browse' }),

    commitSheet: (raw) => {
      const s = get();
      const index = s.sheet;
      if (index === null) return false;
      const ok = s.applyOp((src, d) => {
        const seg = d.segments[index];
        if (seg === undefined || seg.kind === 'markdown') {
          throw new TypeError('the sheet block is gone — the doc changed under it');
        }
        return seg.raw === raw ? src : replaceBlockBody(src, d, index, raw);
      }, index);
      // Done lands back on the canvas with the block selected and the
      // "press / for the next block" affordance armed.
      if (ok) {
        set({ sheet: null, sheetDirty: false, sheetFresh: false, slashHintAt: index });
        releaseDraft();
      }
      return ok;
    },

    handleServerEvent: (ev) => {
      if (ev.type === 'meta') {
        // A config change on disk: refetch meta (version, docs dir) and flag
        // a stale tab if the server moved on.
        void fetchMeta()
          .then((meta) => {
            const s = get();
            set({
              meta,
              ...(versionChanged(s.initialVersion, meta.version) ? { updateAvailable: true } : {}),
            });
          })
          .catch(() => {
            /* server unreachable — the next meta event or reconnect retries */
          });
        return;
      }
      const s = get();
      const decision = decideFsEvent(ev, {
        currentSlug: s.currentSlug,
        baseHash: s.baseHash,
        dirty: s.dirty,
      });
      // The doc list is cheap to refresh and every fs event can change it
      // (titles, mtimes, new/removed files).
      void s.refreshDocs();
      if (decision === 'ignore-echo' || decision === 'refresh-list') return;
      const slug = s.currentSlug;
      if (slug === null) return;
      if (decision === 'silent-refetch' || decision === 'refetch-all') {
        // A dirty draft — in the Edit Sheet or in a paragraph — holds the
        // document hostage: both address it by index, and a refetch would
        // move it under them. Keep our (now stale) base. A committed draft's
        // save 409s into the conflict flow; a cancelled one releases the
        // refetch (`releaseDraft`).
        if (draftOpen(s)) {
          set({ refetchOwed: true });
          return;
        }
        refetchOpenDoc(slug);
        return;
      }
      // conflict — fetch the winning content so the banner can offer it.
      void fetchDoc(slug)
        .then((payload) => {
          const cur = get();
          if (cur.currentSlug !== slug) return;
          if (payload.hash === cur.baseHash) return; // raced our own save echo
          set({ conflict: { currentHash: payload.hash, currentSource: payload.source } });
        })
        .catch((err: unknown) => toastReloadFailed(slug, err));
    },

    resync: () => get().handleServerEvent({ type: 'fs' }),

    toast: (message, tone = 'info') => {
      const id = ++toastSeq;
      set({ toasts: [...get().toasts, { id, message, tone }] });
      setTimeout(() => get().dismissToast(id), 5000);
    },

    dismissToast: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
  };
});

/** Convenience: the derived views for the store's current state. */
export function useDerived(): ReturnType<typeof derive> {
  const source = useStudio((s) => s.source);
  const slug = useStudio((s) => s.currentSlug) ?? 'untitled';
  return derive(source, slug);
}
