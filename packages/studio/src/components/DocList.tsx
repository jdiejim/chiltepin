/**
 * "All documents" — the rail's root selection: every doc as a card with a
 * thumbnail of its first structural block (name · folder · edited · check
 * status), most recently edited first. Clicking a card opens it in Edit.
 * With no docs at all, an empty-state hero offers to create the first one.
 *
 * Status shows errors only ("✓ pass" / "N errors") — warnings never block
 * publish, so they never change a doc's status. The count comes from the
 * doc-list payload (`errorCount`, server-computed with an mtime cache); the
 * open doc uses the live in-editor diagnostics instead.
 */

import { useMemo, useState } from 'react';
import { parseDocument } from 'chiltepin-core';
import { renderDocumentSegments } from 'chiltepin-render';
import { useDerived, useStudio } from '../state/store.js';
import { docCheckStatus } from '../lib/checkView.js';
import { docFolder, editedAgo } from '../lib/docList.js';
import { DocCard } from './DocCard.js';
import { IconDoc } from './Icons.js';
import { NewDocDialog } from './NewDocDialog.js';

function EmptyState({ docsDir }: { docsDir: string }): JSX.Element {
  const [creating, setCreating] = useState(false);
  return (
    <div className="stu-doclist-empty">
      <div className="stu-doclist-empty-inner">
        <div className="stu-doclist-empty-icon">
          <IconDoc size={26} />
        </div>
        <div className="stu-doclist-empty-title">No documents yet</div>
        <p className="stu-doclist-empty-sub">
          Every doc is a Markdown file in <code>{docsDir}/</code>. Name one, write its cover, then
          add blocks with “/”.
        </p>
        <button
          type="button"
          className="stu-btn stu-btn-primary"
          onClick={() => setCreating(true)}
        >
          Create your first doc
        </button>
      </div>
      {creating && <NewDocDialog onClose={() => setCreating(false)} />}
    </div>
  );
}

export function DocList(): JSX.Element {
  const docs = useStudio((s) => s.docs);
  const meta = useStudio((s) => s.meta);
  const currentSlug = useStudio((s) => s.currentSlug);
  const showDoc = useStudio((s) => s.showDoc);
  const { diagnostics } = useDerived();

  const docsDir = meta?.docsDir ?? 'docs';
  const liveErrors = diagnostics.filter((d) => d.level === 'error').length;
  const sorted = useMemo(() => [...docs].sort((a, b) => b.mtimeMs - a.mtimeMs), [docs]);
  // The docskin stylesheet for the card thumbnails — the canvas injects its
  // own only once a document is open, and the home grid comes first.
  const skinCss = useMemo(() => renderDocumentSegments(parseDocument('', 'home-skin')).css, []);

  if (docs.length === 0) return <EmptyState docsDir={docsDir} />;

  return (
    <div className="stu-doclist">
      <style>{skinCss}</style>
      <div className="stu-doclist-inner stu-doclist-inner-wide">
        <div className="stu-doclist-grid">
          {sorted.map((d) => (
            <DocCard
              key={d.slug}
              doc={d}
              folder={docFolder(d.slug, docsDir)}
              edited={editedAgo(d.mtimeMs)}
              status={docCheckStatus(d, { slug: currentSlug, errors: liveErrors })}
              onOpen={() => void showDoc(d.slug)}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
