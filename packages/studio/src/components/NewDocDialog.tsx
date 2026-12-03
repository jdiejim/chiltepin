/**
 * The "+ New doc" dialog: one field, the doc's name. Creating lands the
 * author in the cover editor of a blank doc; blocks go in with "/".
 *
 * There is no gallery of starting documents. A doc takes its outline from
 * the facts it has to carry, so the fastest honest start is the cover.
 *
 * The name is checked as it is typed (`lib/newDoc.ts`): a character a file
 * name cannot hold, or a doc that already exists, shows under the field and
 * keeps the dialog open — the typed name is never lost to a toast.
 *
 * Keyboard: Enter creates, Esc closes.
 */

import { useEffect, useRef, useState } from 'react';
import { cleanSlug, slugProblem } from '../lib/newDoc.js';
import { useStudio } from '../state/store.js';
import { IconDoc } from './Icons.js';

export function NewDocDialog({ onClose }: { onClose: () => void }): JSX.Element {
  const newDoc = useStudio((s) => s.newDoc);
  const docs = useStudio((s) => s.docs);
  const docsDir = useStudio((s) => s.meta?.docsDir ?? 'docs');
  const [name, setName] = useState('');
  /** Problems stay quiet until the author tries to create, then track every keystroke. */
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const frame = requestAnimationFrame(() => nameRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      // Creating a doc can raise the review dialog above this one (unsaved
      // edits in the open doc, autosave off). Esc then cancels the review —
      // this dialog stays, with the typed name.
      if (useStudio.getState().review !== null) return;
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const slug = cleanSlug(name);
  const problem = slugProblem(
    slug,
    docs.map((d) => d.slug),
  );
  // An existing doc is worth saying at once; "give it a name" and bad
  // characters wait for the first attempt, so an empty dialog is not an error.
  const shown = problem !== null && (tried || (slug !== '' && problem.startsWith('A doc named')));

  const create = (): void => {
    if (busy) return;
    setTried(true);
    if (problem !== null) {
      nameRef.current?.focus();
      return;
    }
    setBusy(true);
    void newDoc(slug).then((created) => {
      // The store has already said why in a toast when the write failed; the
      // dialog stays open with the name intact so the author can retry.
      if (created) onClose();
      else setBusy(false);
    });
  };

  return (
    <div
      className="stu-dialog-backdrop"
      onMouseDown={(e) => {
        if (rootRef.current !== null && !rootRef.current.contains(e.target as Node)) onClose();
      }}
    >
      <div
        className="stu-import"
        ref={rootRef}
        role="dialog"
        aria-modal="true"
        aria-label="Create a new doc"
      >
        <div className="stu-import-head">
          <span className="stu-import-glyph">
            <IconDoc size={15} />
          </span>
          <h2>New doc</h2>
        </div>
        <p className="stu-import-text">
          {slug === '' ? (
            <>
              Name the doc. It starts as a cover in <code>{docsDir}/</code>; add blocks with “/”.
            </>
          ) : (
            <>
              Creates <code>{`${docsDir}/${slug}.md`}</code> with a cover. Add blocks with “/”.
            </>
          )}
        </p>
        <input
          ref={nameRef}
          className="stu-import-slug"
          type="text"
          aria-label="Doc name"
          aria-invalid={shown}
          aria-describedby={shown ? 'stu-newdoc-problem' : undefined}
          placeholder="name, e.g. guides/onboarding"
          autoComplete="off"
          spellCheck={false}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              create();
            }
          }}
        />
        {shown && (
          <p className="stu-import-problem" id="stu-newdoc-problem" role="alert">
            {problem}
          </p>
        )}
        <div className="stu-import-foot">
          <span className="stu-import-hint">Enter creates · Esc closes</span>
          <button type="button" className="stu-btn" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="stu-btn stu-btn-primary"
            onClick={create}
            disabled={busy}
          >
            Create
          </button>
        </div>
      </div>
    </div>
  );
}
