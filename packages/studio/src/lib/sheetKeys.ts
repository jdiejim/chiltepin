/**
 * What a key means to the open Edit Sheet — the decision half of its
 * window-level key handling, kept pure so the rule is testable without a DOM.
 *
 * The sheet hears each keydown twice, once per phase, and acts in exactly one:
 *
 * - ⌘⏎ (Done) in the CAPTURE phase, ahead of the field under the caret.
 * - Esc (Cancel) in the BUBBLE phase. Every popover that can sit beside or
 *   above the sheet — the check results, Share, Settings, the delete confirm,
 *   the shortcuts card, a grid cell's details — closes itself on Esc from a
 *   capture-phase listener and stops the event there. Listening in the bubble
 *   phase, the sheet only ever sees an Esc nobody else claimed, so one press
 *   closes one layer and a draft is never discarded by an Esc meant for a
 *   popover.
 */

/** The phase of the window listener that heard the key. */
type KeyPhase = 'capture' | 'bubble';

/** The state the decision depends on, gathered by the component. */
interface SheetKeyContext {
  /** The review dialog floats above the sheet and owns Esc / ⏎ while open. */
  readonly reviewOpen: boolean;
  /** The key was pressed inside an open combobox (Esc reverts + closes it). */
  readonly comboOpen: boolean;
  /** A floating micro-editor of the sheet is open (Esc closes that first). */
  readonly floatingOpen: boolean;
  /** The key was pressed in an array row's textarea (⌘⏎ advances the row). */
  readonly rowTextarea: boolean;
}

/**
 * @returns `'cancel'` to discard the draft and close, `'done'` to commit and
 *   close, or `null` when the key is not the sheet's to handle in this phase.
 */
export function sheetKeyAction(
  e: { readonly key: string; readonly metaKey: boolean; readonly ctrlKey: boolean },
  phase: KeyPhase,
  ctx: SheetKeyContext,
): 'cancel' | 'done' | null {
  if (ctx.reviewOpen) return null;
  if (e.key === 'Escape') {
    if (phase !== 'bubble') return null;
    if (ctx.comboOpen || ctx.floatingOpen) return null;
    return 'cancel';
  }
  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
    if (phase !== 'capture') return null;
    return ctx.rowTextarea ? null : 'done';
  }
  return null;
}
